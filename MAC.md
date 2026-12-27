# Neko 10.6 para Mac

[Descargas de la versión](https://github.com/akadoshin/neko/releases/latest) · [Qué ha cambiado](Novedades.md) · [Búfer, saltos y recuperación](Rendimiento.md)

Neko es un cliente independiente de [JKAnime](https://jkanime.net/), [AnimeAV1](https://animeav1.com/), [TioAnime](https://tioanime.com/), [HentaiLA](https://hentaila.com/) y [Hentai.tv](https://hentai.tv/) para Mac con Apple Silicon y macOS 14 o posterior. Integra una selección de episodios de canales de YouTube y consulta nombres alternativos con [AniList](https://anilist.co/). Necesitas internet para actualizar el catálogo y ver vídeos en línea. Puedes abrir tus descargas sin conexión.

## Cuenta Neko

Desde **Preferencias → General → Cuenta y sincronización** puedes continuar una serie en otro dispositivo. [Cómo vincular, desconectar y borrar](Backend.md).

## Revisión 9.7

- **Progreso por perfil.** Se conservan los 200 registros recientes y se compactan los anteriores con metadatos compartidos por edición. Al reanudar se consulta el número y se verifica la identidad de la obra. Neko avisa si la biblioteca del perfil llega al límite de 6.000.000 de bytes y conserva la última copia válida. Evita volver a guardar con una versión anterior, que solo reconoce el tramo reciente. Los registros descartados antes de actualizar no se pueden recuperar con este cambio.
- **Borrar progreso** incluye la actividad de archivos personales aunque nunca se haya visto un episodio en línea. Se mantienen los vídeos y los favoritos. Los archivos y sus índices pertenecen a cada perfil.
- **Cambio de copia.** Si falla la fuente de un episodio pausado, el reproductor intenta conservar la posición y la pausa al pasar a la siguiente copia. El visor de canales también mantiene ese estado cuando permite controlar el episodio.
- **Mika.** La coincidencia de título del índice tiene prioridad frente a alias secundarios. Una caída del modelo local no debe ofrecer enviar consultas privadas de lista, perfil o progreso al análisis externo. Los archivos importados se excluyen de las referencias públicas.
- **Regresión.** Ejecuta `Tests/Progress/run.sh`, `Tests/Native.command`, `Tests/OfflineApp/run.sh`, `Tests/Playback/run.sh`, `Tests/Channels/run.sh` y `node --test Tests/*.test.cjs Tools/editorial.test.mjs`. Las pruebas en macOS crean datos temporales. Las comparaciones en vivo dependen de la red. Ejecuta `Tests/Leaderboard.command` y `Tests/Reception.command` por separado.

## Descargas y archivos personales

En el reproductor pulsa **⌥⌘S** o **Ajustes → Descargar para ver sin conexión**. Cuando esté disponible también verás la flecha de descarga en la barra superior. Revisa el título y la copia que tienes abierta antes de confirmar. Neko conserva el archivo tal como lo ofrece la fuente. Las pistas externas y los subtítulos superpuestos pueden quedar fuera.

Abre **Mi lista → Descargas** o pulsa **⌘⇧D**. Encontrarás los vídeos guardados por este perfil. Mi lista sigue siendo una colección de favoritos independiente.

- **Importar** añade copias de tus propios MP4, M4V y MOV. **Desde enlace** admite una URL directa de un vídeo autorizado por HTTPS. **Guardar como…** exporta una copia a la carpeta que elijas. Eliminar la descarga conserva el original importado y las copias exportadas.
- Cada perfil dispone de una cola de 25 trabajos con una transferencia activa. Mantén abierta la app hasta que termine. Puedes cerrar el panel y seguir viendo. La pausa de red conserva la conexión mientras el servidor la mantenga. Reintentar empieza desde cero. Al salir de Neko se pierden los trabajos pendientes y sus enlaces.
- **Preferir copias locales** usa una copia del mismo origen, título y episodio al reproducir desde el catálogo. De forma predeterminada se activa la selección de copias cuando el navegador detecta que está sin conexión. Puedes reproducir siempre desde Descargas. Los episodios consecutivos guardados admiten avance automático según el perfil. Recordar el progreso rige también para las copias locales. Borrar el historial reinicia las posiciones.
- La carpeta del perfil en `Application Support/Neko/Descargas` contiene archivos con nombres aleatorios y un índice con títulos, tamaños y posiciones. La carpeta de la cabecera abre Finder. Ocultar títulos en el panel es una opción visual. Los perfiles comparten la misma cuenta de macOS. Al eliminar un perfil Neko intenta mover su carpeta a la papelera.
- El máximo es 8 GiB por archivo con 512 MiB de reserva. El motor acepta archivos directos en servidores públicos por HTTPS en el puerto habitual, respuesta 200 con longitud conocida y sin redirecciones. No envía cookies, usuario ni contraseña. Rechaza documentos, vídeos protegidos, manifiestos HLS y DASH y fuentes que no exponen un archivo descargable. Para servicios externos como Crunchyroll consulta las [opciones oficiales](https://help.crunchyroll.com/es/article/how-do-i-download-content-to-watch-offline).
- Tras verificar el contenedor, AVFoundation comprueba la pista y decodifica un fotograma. [WKURLSchemeHandler](https://developer.apple.com/documentation/webkit/wkurlschemehandler) recibe las solicitudes de lectura del reproductor. El permiso es temporal, se entrega por sesión y se revoca al salir o cambiar de vídeo. La biblioteca no sirve vídeos en la red local.

Pruebas de macOS con Swift, ffmpeg y Python 3 en carpetas temporales. Ejecuta `Tests/OfflineTransfer/run.sh`, `Tests/OfflineShelf/run.sh`, `Tests/OfflineScheme/run.sh`, `Tests/OfflinePlayback/run.sh`, `Tests/OfflineUI/run.sh` y `Tests/OfflineApp/run.sh`. La prueba opcional `Tests/OfflineTransfer/public.sh` usa internet y comprueba el [ejemplo de MP4 de MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video) con el motor de producción. El archivo de ejemplo se elimina al terminar.

## Transmitir a un televisor u otra pantalla

Durante un vídeo pulsa el icono de Transmitir o **⌘⇧T**. También hay un acceso en la miniatura y en los paneles del Mac. Neko espera a que elijas el destino.

- **AirPlay de vídeo** aparece al tener acceso a un elemento de vídeo que admita el selector de WebKit y ofrezca una fuente compatible. Elige el dispositivo en el selector de macOS. Vuelve a abrirlo y selecciona el Mac para terminar. El receptor debe poder reproducir la fuente. En visores integrados mediante mensajes o vídeos sin una fuente transferible, elige otra pantalla. Las reacciones del reproductor y los subtítulos superpuestos en la ventana pueden quedarse en el Mac al enviar solo el vídeo.
- **Pantalla extendida**. Conecta el televisor por HDMI o utiliza Centro de control → Duplicar pantalla para elegir un equipo compatible y ampliar tu escritorio. También puedes conectar un iPad mediante Sidecar. Selecciona el nombre del destino en Neko. La misma ventana ocupa esa pantalla. En el Mac quedan el mando, el chat de Ver juntos y el temporizador. El botón de la esquina reduce el mando. **⌘⇧T** lo amplía otra vez. Pulsa **Volver al Mac** o **⌥⌘T** para restaurar la ventana. Si el sonido se queda en el ordenador, elige **Salida de sonido**.
- **Google Cast**. Abre la vista local en Chrome y selecciona la ventana de Neko. Revisa la imagen y en el menú de Chrome transmite esa pestaña al Chromecast o Google TV. Usa **Solo imagen**. Se verá todo lo que aparezca en la ventana que elegiste. La página pide vídeo sin audio y sin grabar un archivo. El sonido queda en el Mac. Para terminar, detén la captura en la pestaña y la transmisión en Chrome. Los permisos y la disponibilidad los gestionan Chrome y macOS. Algunos vídeos protegidos pueden aparecer en negro.
- **Duplicación**. Si macOS está duplicando el escritorio completo, usa pantalla completa en Neko. Las demás ventanas y notificaciones pueden verse en la televisión. Neko solo enumera pantallas independientes disponibles en el sistema.

Las pruebas `Tests/TVWindow/run.sh`, `Tests/TVControls/run.sh`, `Tests/CastTab/run.sh` y `Tests/Playback/run.sh` cubren la ventana, el mando, la pestaña y la interfaz de AirPlay. Usan vídeo H.264 local, pantallas simuladas, eventos controlados y un flujo de vídeo de un lienzo. No activan receptores de hardware. Consulta la guía de la distribución para los requisitos de conexión.

## Ver juntos

Abre la sala con **⌘⇧J**, el menú **Ver juntos**, el botón de los dos gatos o el panel de escritorio. Se necesitan dos dispositivos con esta versión de Neko, Mac o iPhone. Una persona elige **Crear sala → Misma red**, crea la invitación y la envía por un canal privado. La otra pulsa **Unirme** y pega el código, verifica la dirección y acepta. El código contiene la clave de la sala y caduca en diez minutos. El portapapeles y la aplicación de mensajería quedan bajo tu control.

- Para la conexión directa hace falta una red local IPv4 privada con tráfico entre equipos. Concede el permiso de red local de macOS si lo solicita. Si estás en otra red, elige **A distancia** e introduce la dirección de tu propio [servidor de enlace WSS](Relay/README.md). La aplicación se entrega sin servidor público. El operador puede observar la dirección IP, el identificador aleatorio, los tiempos y el volumen de tráfico.
- Quien tiene el turno abre el vídeo, pulsa **Compartir y pausar** y espera. La otra persona pulsa **Abrir en este Mac**. Los dos pulsan **Estoy listo**. Tras tres segundos, arranca la reproducción desde la posición de quien propuso el episodio. Al terminar, puedes elegir otro episodio y volver a compartirlo. Para cambiar quién elige, retira la propuesta con la equis y pulsa **Pasar el turno a mi pareja**.
- **Siguiente episodio juntos** aparece cuando hay otro episodio disponible y está activa la reproducción automática en el perfil. Los dos deben activar el interruptor en la sala. Al terminar ambos, Neko comprueba que coincidan la serie y el siguiente episodio, abre los vídeos en pausa, compara su duración e inicia otra cuenta de tres segundos. Puedes detener el avance desde el panel. La sala espera hasta 45 segundos para preparar los vídeos. Si la carga falla o los montajes difieren, podrán volver a elegir sin perder el chat. La opción requiere el reproductor integrado, dos copias en línea y ambas pantallas activas. Respeta el temporizador al terminar el episodio y excluye películas, ficheros privados y fuentes externas.
- Ambos controlan pausa, posición y velocidad. Cada dispositivo conserva su volumen, pantalla y proveedor de vídeo. El reloj de quien propone ordena las acciones. Una interrupción de búfer pausa al otro lado. El botón de flechas circulares solicita sincronización inmediata. **Ya vuelvo** pausa y envía un aviso. La flecha del encabezado oculta el panel. **Salir de la sala** cierra la conexión.
- Pulsa una de las seis reacciones o usa **⌥⌘1** a **⌥⌘6**. El botón de destellos oculta las animaciones en tu pantalla. Pulsa el tiempo junto a un mensaje para volver juntos a la escena mientras siga activa esa propuesta. La sala conserva los últimos 48 mensajes o reacciones en memoria, con un máximo de 240 caracteres por mensaje. Se borran al salir o cambiar de perfil.
- Cada dispositivo reproduce su propio vídeo y aplica sus ajustes de historial. El canal de sala usa CryptoKit ChaChaPoly. Envía identificadores del episodio propuesto, tiempos, controles, reacciones y mensajes. Las fichas privadas omiten el título, el catálogo, la ruta y el número de episodio. En ese caso hay que abrir el vídeo manualmente en ambos equipos. Para reconocer una coincidencia se usa una huella específica de la sala y la duración. Quien conoce el contenido puede reconocerlo.
- La sincronización requiere un reproductor controlable de Neko con duración conocida, mismo origen de catálogo, ficha y episodio. Se admite una diferencia de duración de hasta tres segundos. Dos ediciones de igual duración pueden tener montajes distintos. En YouTube, Crunchyroll y visores externos sin acceso al medio quedan disponibles los mensajes del panel. Si la conexión se pierde, vuelve a crear una invitación.

El emblema y los seis gatos se comparten entre SwiftUI y WebKit. Para verificar los trazos originales ejecuta `node Tools/duo-art.mjs --check`.

Las pruebas reproducibles están en `Tests/DuoLocal/run.sh`, `Tests/DuoLink/run.sh --relay`, `Tests/DuoRelay/run.sh`, `Tests/DuoRoom/run.sh`, `Tests/DuoPanel/run.sh` y `Tests/DuoPlayback/run.sh`. Las dos pruebas con enlace local requieren Node.js 22 o posterior y npm. La última usa ffmpeg con libx264. Los bancos compilan con CHECKS y usan 127.0.0.1. En producción, las conexiones a distancia exigen WSS.

## Mini reproductor y accesos rápidos

En el menú **Reproducción** puedes controlar los accesorios del Mac. Durante un vídeo pulsa **⌘⇧M** o el icono de miniatura. Arrastra la franja superior, cambia el tamaño desde el borde y regresa con el mismo atajo o doble clic en la franja. Si estás a pantalla completa, la ventana debe completar la salida antes de reducirse. En canales integrados, usa el botón para restaurar de la franja nativa. La ventana conserva el mismo documento de reproducción y no inicia una segunda descarga.

- El gato en la barra de menús abre los controles sin tener que buscar la ventana. Durante la reproducción muestra un indicador de avance. El panel permite pausar, saltar 10 segundos, abrir la miniatura y, en episodios compatibles, ir al anterior o siguiente. Sin reproducción puedes continuar desde el historial del perfil, abrir Mika, buscar o ir a Mi lista.
- **⌘⇧E** muestra u oculta el panel de escritorio. Arrástralo por el encabezado. La chincheta alterna entre el escritorio y el nivel flotante. Para recuperar un panel perdido, elige **Reproducción → Centrar panel de escritorio**. La opción de la barra y la del panel son ajustes del Mac. Los títulos y el progreso pertenecen al perfil activo. El ojo oculta los títulos en ambos paneles. Los catálogos privados envían un nombre genérico.
- En **Temporizador**, programa una pausa dentro de 15, 30, 45 o 60 minutos o detén el avance al terminar este vídeo. Se puede cancelar desde el mismo menú. Salir del reproductor cancela el temporizador. La opción de fin de vídeo no se ofrece dentro de una lista administrada por YouTube. Algunos visores externos solo permiten controlar la ventana.
- Los paneles funcionan mientras Neko está abierta. La miniatura es una ventana flotante de macOS con el reproductor original. Esta distribución no instala una extensión de WidgetKit ni una app de iOS.

Las pruebas de controles están en `Tests/Desk/run.sh`, `Tests/Playback/run.sh` y `Tests/Channels/run.sh`. El banco `Tests/Window/run.sh` usa FFmpeg con libx264 para crear un vídeo sintético temporal y comprobar que sigue avanzando mientras se redimensiona la ventana. Las pruebas evitan perfiles y proveedores reales.

## Recorrer Neko

**Mi lista** tiene búsqueda dentro del perfil, orden por título o año y filtros para encontrar películas, títulos en curso y títulos sin empezar. La clasificación por progreso depende del historial que hayas decidido guardar. Para volver a mostrarlo todo, usa el filtro Todo y borra el texto. Escape limpia el campo cuando está activo. Las flechas recorren las filas de portadas y las teclas Inicio y Fin llevan a los extremos.

**Preferencias** se abre con ⌘ y coma. Usa las flechas verticales en la columna izquierda para recorrer General, Reproducción, Catálogo y Privacidad. La región de Crunchyroll sigue en Catálogo. Los ajustes de progreso están en Privacidad. Arriba encontrarás tu perfil, el selector de perfiles y Mika.

En **Explorar** puedes elegir una década y después afinar los años. Mayús y clic excluye directamente un género. Al buscar en una ventana ancha, apunta a una sugerencia para ver la portada y los datos de esa edición. En el reproductor, abre el engranaje para ver la velocidad y la información de conexión.

Para verificar Mi lista y Preferencias con un perfil desechable, ejecuta `python3 -B Tests/Home/check.py ../prueba-lista --shelves --runtime ../compilacion-inicio`.

## Buscar por nombre o por historia

Abre la lupa y escribe parte de un nombre. En la barra superior verás también opciones para seguir viendo y recuperar títulos de tu lista cuando haya datos en el perfil. Puedes escribir un alias en otro idioma, una temporada o un año. Dentro de Explorar, las sugerencias respetan los filtros activos.

Usa ↑ y ↓ para elegir, → al final del texto para completar, Retorno para abrir la opción resaltada y Esc para cerrar el menú. Sin una selección, Retorno interpreta la consulta. El último renglón permite buscar las palabras literalmente.

Si recuerdas una escena, prueba «una chica conectada a internet y a un mundo alterno». Con la IA del perfil activada, Neko busca por significado en el Mac. Abre **Ver coincidencias por trama** para ampliar el resultado o **Preguntar a Mika** para aportar más pistas. Una descripción ambigua puede dar varias sugerencias. Una frase con condiciones de género, años o episodios puede convertirse en filtros de Explorar.

Mientras escribes, Neko puede cargar portadas de las fichas sugeridas. El texto parcial se procesa en el equipo. Al confirmar la búsqueda o abrir una ficha se pueden consultar los catálogos por internet. Consulta [el recorrido de pruebas del buscador](Tests/Autocomplete/README.md).

## Explorar

Usa la lupa para buscar títulos, alias, estudios o temas. Para una frase como «Series de fantasía sin romance entre 2010 y 2025 con máximo 26 episodios», pulsa Mika. Los filtros quedan visibles y puedes quitarlos uno a uno. Enter reconoce también búsquedas compuestas con límites explícitos.

Abre **Combinar filtros**. Un clic incluye un género, el segundo lo excluye y el tercero lo quita. Elige si deben coincidir todos los géneros incluidos o cualquiera. Se aplican siempre todas las exclusiones y todos los temas elegidos. El contador anticipa el resultado sin cambiar la lista hasta aplicar. Las películas no admiten límites por episodios. La duración corresponde a una película o un episodio.

Puedes filtrar por Mi lista y Sin empezar, usar Para mí, cambiar el orden o abrir una ficha al azar de los resultados generales. Guarda hasta ocho combinaciones por perfil. El recuento corresponde al índice instalado y las fichas disponibles durante la sesión, con datos conocidos para las condiciones indicadas. Los menús rápidos conservan la navegación en línea.

Consulta [cómo se construye el índice](Tools/ExploreIndex.md) y [cómo se verifica la interfaz](Tests/Explore/README.md). El comando `NEKO_AI_LIVE=1 Tests/ExploreModel.command` incluye inferencia real en un Mac compatible.

## Top de Inicio y Novedades

Los puestos se leen de izquierda a derecha en dos filas. Deja el puntero sobre una miniatura para verla ampliada. Con el teclado, usa las cuatro flechas, Inicio y Fin. Retorno abre la ficha y Tab lleva a las acciones del título seleccionado. Los dos botones del encabezado recorren la clasificación en ambas direcciones.

El orden corresponde al catálogo recibido. Si falta esa clasificación, Inicio puede mostrar «Por nota · Índice local», con hasta diez obras puntuadas de familias distintas. Aplica las exclusiones del perfil y conserva la fuente de la nota. En Inicio las imágenes se cargan al aproximarse a la sección. En Novedades hay espacio para una sinopsis cuando está disponible. La ficha muestra el cartel completo y conserva el puesto al volver. Para una navegación sin transiciones, desactiva **Animaciones** en Preferencias o activa **Reducir movimiento** en macOS.

## La portada y las fichas

Las miniaturas de la derecha cambian el destacado. También puedes usar las flechas del teclado o deslizar dos dedos horizontalmente sobre la portada. El botón inferior controla la rotación. La franja de tinta se anima cuando se permite el movimiento.

En Inicio, deja el puntero un instante sobre un cartel público de una fila. La ficha se amplía sin mover las demás tarjetas. Muestra el cartel original, los datos disponibles y acciones para reproducir, guardar, valorar y abrir el detalle. Con el teclado usa ← o → para cambiar de título, ↓ para las acciones, ↑ para volver y Esc para cerrar la ficha rápida.

Las colecciones de tres títulos reúnen series o películas con un tema común. **Ver más** abre Explorar con sus filtros. El cruce de dos gustos aparece cuando hay suficientes obras de ambos géneros. Las filas de notas usan la escala sobre diez y las series cortas indican la cantidad de episodios.

En **Novedades** puedes recorrer tres destacados cuando hay suficientes fichas públicas. Si hay un episodio reciente de la misma edición, se puede abrir directamente. Cuando faltan las actualizaciones, el índice se presenta por año y se identifica como local.

## Inicio por perfil

Inicio, Explorar y Buscar comparten las 3.772 ediciones verificadas del directorio instalado. Inicio las combina con los listados disponibles y, cuando está permitido, las fichas públicas que se hayan explorado durante la sesión. Las recomendaciones reservan espacio para tus distintos gustos. Al elegir una categoría, se muestran juntas las filas de ese género, antes de las novedades generales.

**Otra selección** renueva las sugerencias sin modificar tus gustos. **Ver todo** abre Explorar con los criterios de la fila y conserva tus exclusiones de género. Allí puedes ajustar los filtros o buscar una temporada específica. El botón de regreso recupera tu posición en Inicio.

Si la portada de un proveedor falla, sus fichas verificadas siguen disponibles para descubrir títulos. Las novedades y los vídeos en línea necesitan conexión. Al abrir una ficha indexada cuya fuente no responde, Neko puede buscar una copia con la misma edición y episodios confirmados.

La primera portada y las filas de descubrimiento parten de los géneros, el formato preferido y los favoritos. Con el aprendizaje activado también cuentan Mi lista y el historial permitido. Las etiquetas bajo el destacado enfocan temporalmente la selección. El corazón y el ojo tachado permiten corregirla desde la misma pantalla. Mis gustos permite deshacer ambas acciones.

La página conserva los estrenos y Seguir viendo en orden. Las imágenes proceden de la galería o de los episodios del título correspondiente. Si solo hay una carátula, la imagen central conserva sus proporciones. El modo discreto sigue controlando las imágenes para adultos.

Las pruebas de interfaz y modelo se explican en [Tests/Home/README.md](Tests/Home/README.md). Ejecuta `NEKO_AI_LIVE=1 Tests/HomeModel.command` para incluir generación real en el banco del modelo local.

## Recordar una historia

En Mika puedes contar una escena aunque no recuerdes el nombre. Una pregunta y un fragmento sin signos pueden activar el mismo reconocimiento. La ficha indica una posible coincidencia y deja añadir una pista. Las preguntas por números, los nombres explícitos y las peticiones de recomendaciones usan sus propias vistas.

Apple Intelligence procesa la intención y puede proponer títulos. Mika cruza las propuestas con palabra clave, significado, formato y edición. Los resultados de tramas y los controles quedan documentados en [Mika](Mika.md) y en la [batería de conversaciones](Tests/MikaScenarios/README.md). La preparación de los índices de tramas no necesita claves de nube.

## Conversaciones y controles de calidad

- Con **⌘J**, prueba «¿Cómo activo la reproducción automática?». La guía enlaza el panel de ajustes de Neko, muestra el estado actual de las opciones binarias y deja la decisión en tus manos.
- La búsqueda da prioridad al título literal frente a las secuelas. Puedes pedir «¿Cuánto puntúa Naruto en AniList?» y seguir con «¿Y ahora según MyAnimeList?». Una fuente sin datos no borra la edición de referencia.
- En una consulta de notas por género, Mika compara los máximos de la selección evaluada con las mismas fuentes. En una pregunta sobre la trama puede seguir con el índice si el modelo declina generar una respuesta. El detalle de la respuesta distingue un rechazo de un problema de servicio.
- La [arquitectura del asistente](Mika.md) y los [recorridos de WebKit](Tests/MikaScenarios/README.md) describen los límites y las pruebas. La nueva batería incluye 626 preguntas diferentes en 77 temas. Las pruebas de regresión de la versión 8.2 van aparte.

## Encontrar una obra sin saber su nombre

Abre **⌘J** y describe lo que recuerdas. Prueba «hay una serie de dos hermanos que son alquimistas, como se llama?». Se muestran las adaptaciones de 2003 y 2009 por separado, con año, portada y episodios. «¿Cuántos episodios tiene la segunda?» sigue el orden de esas fichas. Para acotar la respuesta, pulsa **Añadir una pista** o escribe «¿Y la de 2009?». Un recuerdo demasiado genérico puede requerir otro dato.

- Apple Intelligence clasifica la pregunta y puede proponer hipótesis privadas. Si no propone ninguna, se usan las pistas verificables. `Service/Director.swift` elige la ruta de identificación. `identify.js` consulta la base SQLite local a través de `Knowledge.swift`, compara palabras, personajes y temas, y conserva la edición y el formato. La similitud temática, el año y una hipótesis por sí solos no demuestran la identidad.
- El índice complementario agrupa 35.617 relaciones entre 10.553 obras y 114 conceptos. Otro recurso reúne los vocabularios de 2.439 sinopsis públicas. Las coberturas se solapan. El cliente prepara las listas de palabras en memoria al pedir la primera identificación. Los datos empaquetados no contienen preguntas ni historial. Para regenerar estos recursos consulta [Pistas de trama](Tools/Clues.md).
- Las fuentes externas de catálogo pueden recibir el nombre canónico ya verificado para buscar una edición, nunca la descripción libre de esta ruta. Solo las coincidencias del catálogo tienen acciones de biblioteca. «Buscar en Neko» permite comprobar la disponibilidad de las referencias. La disponibilidad actual del vídeo se comprueba al reproducir.
- La vista por pistas conserva la numeración y los detalles de las ediciones. Si hablan de un personaje de una obra conocida o de una estadística, se utilizan las herramientas de conversación o de datos. Las interpretaciones pueden equivocarse y el índice es parcial.
- Ejecuta los recorridos `identify` y `recall` de [MikaScenarios](Tests/MikaScenarios/README.md) y `NEKO_AI_LIVE=1 Tests/CompanionIdentify.command` para verificar la integración real en un Mac compatible.

## Respuestas adaptativas de Mika

En **⌘J** prueba «Recomiéndame algo según mis gustos» y después «Dame otras». **Portadas** y **Lista** alternan la composición del turno sin llamar al modelo ni cambiar el orden de las opciones. Las respuestas guardadas vuelven a abrirse con la presentación inicial. El estante de Mi lista, los motivos de similitud y las búsquedas usan los mismos controles de edición.

- **Compara los episodios de Naruto y Frieren** presenta ambas fichas en paralelo. Si añades «Death Note» con cada título entre comillas, aparece un gráfico por título. Solo se dibujan barras relativas cuando la medida es comparable.
- **¿Cuántos episodios tiene Naruto?** ofrece **Planear maratón**. Los controles ajustan el ritmo por día y calculan los primeros siete días en memoria. Las cifras estiman el visionado desde el principio. El ajuste no cambia el historial ni programa recordatorios.
- **¿Qué dicen las reseñas de Frieren?** permite revisar las muestras de cada proveedor disponible y consultar cómo se compone la valoración.
- `scenes.js` usa la intención, los datos y el número de obras para componer la respuesta. `discovery.js` define las variantes de exploración. El modelo no envía HTML ejecutable. Las presentaciones admiten el color de perfil, paneles estrechos y reducción de movimiento. Ejecuta `python3 -B Tests/Scenes/matrix.py` para comprobar las composiciones en WebKit.

## Datos y comparaciones en Mika

Abre **⌘J**, escribe «¿Cuál es la serie que más capítulos tiene?» y prueba «¿Y la segunda?». También puedes preguntar «¿Cuántos episodios tiene Naruto?», «¿Y si veo 2 episodios al día?», «¿Qué series tienen más episodios que esa?», «¿Cuánto dura cada episodio de Frieren?», «¿Y para Naruto?» o «¿De dónde sale esa cifra?».

- Con la IA activa y disponible, Apple Intelligence interpreta cada mensaje admitido, incluidos los saludos y los cálculos. El servicio local valida el plan. Las cantidades, duraciones y fechas las obtiene del índice. Una consulta fuera de cobertura puede devolver una aclaración o un aviso de falta de datos.
- La tabla de datos cuantitativos conserva 21.812 ediciones. Para un ranking se requieren una medida válida, portada, identificador de MyAnimeList o AniList y al menos dos enlaces de referencia. Los enlaces no equivalen a votos ni a verificaciones independientes. Las series se limitan a TV y ONA de más de un capítulo en este último caso. La clasificación inicial de episodios incluye 4.944 series de producción japonesa. **Todos los orígenes** alcanza 8.786, incluidas producciones sin país identificado. Para el mínimo de episodios se prioriza el conjunto de series finalizadas. Se puede especificar otro estado.
- El recuento corresponde al **4 de julio de 2026** y puede discrepar entre fichas. Una emisión puede reunir varias historias. Las temporadas se mantienen separadas y los duplicados se consolidan por identificadores y edición. El tiempo total de una serie usa episodios por minutos habituales. Es una estimación sin pausas. Los largometrajes usan la duración de la ficha.
- **Buscar en Neko** comprueba si aparece una edición en los catálogos conectados. Las referencias sin edición local carecen de acciones de biblioteca y reproductor. Para consultar el catálogo cargado, pregunta «¿Qué serie tiene más capítulos en Neko?». La comparación usa hasta 200 fichas disponibles en memoria y no comprueba cada vídeo. Para comparar guardados, usa «¿Qué serie de mi lista tiene más episodios?».
- Para probar la integración, ejecuta `python3 Tests/MikaScenarios/check.py --suite facts --directory ../mika-datos` con una ruta nueva. El recorrido utiliza WebKit, el servicio local y una lectura independiente de SQLite. Ejecuta también `node --test Tests/*.test.cjs` y `Tests/Knowledge.command`. Las pruebas de conversación, notas y diseño se describen en [el recorrido de Mika](Tests/MikaScenarios/README.md).

## Clasificaciones por género en Mika

En **⌘J**, pregunta «¿Cuál es la serie mejor calificada de los géneros que me gustan?». Las etiquetas muestran los géneros que usó Mika. Cada título debe compartir al menos uno y respetar las exclusiones. Entre las ediciones con notas comparables, el primer puesto corresponde a la media pública más alta de la muestra. **Ordenar por afinidad** permite elegir entre las fichas mostradas según el perfil.

- Los géneros que elijas en **Mi perfil** tienen prioridad. Si no has elegido ninguno, Mika puede usar hasta tres géneros deducidos de tus favoritos y de la actividad que permiten tus ajustes. Si faltan datos, puedes responder con un género para esa consulta o abrir **Elegir mis géneros**.
- Prueba «¿Y en películas?», «¿Y según MyAnimeList?» y «¿Y solo de fantasía?». **Nota de la primera** explica las mismas cifras y fuentes de la tarjeta. En una pregunta nueva, el formato y la fuente se vuelven a determinar.
- «Que todavía no he visto» excluye los títulos con progreso registrado en el historial de este perfil. No hay información sobre lo visto fuera de Neko.
- Las clasificaciones usan las listas públicas disponibles y las fichas con notas verificables que conoce Neko. Mika indica cuántas ediciones se pudieron comparar. La posición puede cambiar al cambiar de fuente o de fecha.
- Ejecuta `node --test Tests/ProfileQueries.test.cjs Tests/Scoreboard.test.cjs Tests/Scenes.test.cjs` para comprobar la interpretación, los filtros y la interfaz. `Tests/MyAnimeList.command` verifica la cola y la caché.

## Consultar notas con Mika

En **⌘J**, escribe «Busca Sousou no Frieren» y «¿Qué series hay mejor calificadas que esa?». Si hay ambigüedad, elige una de las tarjetas. **Cómo se calcula** explica las notas y sus exclusiones con los datos del turno. **Analizar reseñas** consulta muestras de AniList y MyAnimeList. **¿Encaja conmigo?** cruza el perfil con la ficha y puede usar Apple Intelligence en el Mac. Prueba «Compara las notas de Naruto y Frieren» y después «¿Y según MyAnimeList?».

- `Reception.swift` une hasta 50 entradas de AniList y hasta 100 de MyAnimeList vía Tenrai por formato. Verifica edición, IDs y datos de IMDb cuando existe una correspondencia. La primera carga del índice de IMDb puede continuar en segundo plano. `ReviewSample.swift` procesa en memoria reseñas seleccionadas por utilidad, sin almacenar el texto ni nombres de usuarios. Su mediana y las menciones de temas describen la muestra.
- `reception.js` cruza las fuentes con las fichas y valoraciones de Neko, los metadatos del índice local y las señales del perfil. Excluye duplicados y distingue temporada de serie completa. `Service/Consensus.swift` calcula las notas a partir de una tabla numérica. Una comparación usa la misma combinación de fuentes en todas sus filas. Cuando hay varias, cada una tiene el mismo peso. Para clasificaciones amplias se elige la combinación con mayor diversidad y cobertura suficiente. El orden personalizado es independiente de la nota pública.
- Los proveedores reciben identificadores o títulos del catálogo y parámetros de búsqueda. El historial y los gustos permanecen en el Mac. Los resultados cubren una muestra, dependen de los datos disponibles y no implican que se haya probado el vídeo. Al desactivar **Valoraciones en internet** se suspenden estas consultas.
- `Tests/Reception.command` y `Tests/ReviewSample.command` verifican en vivo la unión de fuentes y el análisis de reseñas. `python3 Tests/Consensus.py /ruta/Neko.app` comprueba el motor numérico del ejecutable firmado, incluidas fuentes ausentes, empates y redondeos.
- `Tests/Leaderboard.command` comprueba las respuestas de AniList en vivo y la validación de la consulta.
- `node --test Tests/Scoreboard.test.cjs` revisa las preguntas, las referencias y la recuperación de turnos.
- `python3 -B Tests/MikaScenarios/check.py --suite scores --directory /tmp/neko-notas-$(date +%s)` compila la app con un perfil temporal y comprueba la conversación, los botones y las notas visibles en WebKit.

## Configurar con Mika

Abre **⌘⇧P → Configurar con Mika**. Al elegir géneros, la lista de Favoritos parte de tus gustos. Se alternan familias y se muestran tendencias si hay datos vigentes. Un corazón habilita Afines. Ver otros usa las selecciones del borrador para la siguiente tanda. Al escribir un título se buscan coincidencias locales. Buscar puede consultar los catálogos y resolver nombres alternativos. La última pantalla señala hasta tres recomendaciones de Inicio antes de guardar. Omitir cierra el recorrido sin aplicar el borrador.

- `shortlist.js` calcula las propuestas de Favoritos y los filtros del dado. `starters.js` incorpora 282 fichas del directorio por popularidad del 26 de diciembre de 2026. Para elegir favoritos se amplía esa selección con una muestra por género y formato del índice de Explorar. Se agregan la portada, tendencias de Atlas, favoritos y señales de actividad autorizadas. La selección usa los metadatos de cada obra y las preferencias del perfil. Se descartan fichas ocultas, descartadas o de contenido adulto.
- `Tools/starters.py` cruza los directorios públicos de JKAnime con la base local derivada indicada abajo. Para preparar una edición, coloca las páginas HTML de `/directorio?tipo=animes&filtro=popularidad&p=N` y su equivalente con `tipo=peliculas` en un directorio de preparación como `animes1` a `animes12` y `peliculas1` a `peliculas6`. Ejecuta `python3 Tools/starters.py DIRECTORIO AAAA-MM-DD` en una copia de trabajo. La fecha indica la captura. No se empaquetan las páginas ni se consultan en bloque desde el cliente. El contenido de la fuente puede cambiar.
- `curator.js` y `taste.js` usan la misma selección en el resumen, Inicio y las peticiones de perfil en Mika. Prueba «Para mí» y «Más opciones». Los descartes de recomendaciones no eliminan los títulos de la búsqueda explícita. `signals.js` permite proponer un género en común o un formato con suficiente evidencia. La selección del usuario y los permisos de aprendizaje prevalecen.
- `tuning.js` calcula consejos de reproducción según los ajustes y, cuando el perfil lo permite, las mediciones técnicas disponibles en `routing.js`. Un consejo cambia una opción al pulsarlo y se puede deshacer en el mismo panel. Los ajustes de privacidad siguen bajo control del usuario.
- Verifica con `node --test Tests/*.test.cjs Tools/editorial.test.mjs` y `Tests/Library/run.sh`. Se incluyen pruebas de géneros, búsquedas, perfiles, edición, deshacer, exclusiones, continuidad de la selección y anchura del panel.

## Índice, búsqueda y reproducción

El índice de referencia local y las fuentes de reproducción son independientes. **⌘J** abre Mika. Prueba «Una serie de viajes en el tiempo», «Busca Spirited Away» y «Quiero ver un anime sobre voleibol». Para un lanzamiento consulta también la búsqueda normal y Novedades.

- **Datos públicos**. `Resources/NekoIndex.sqlite` es una base derivada de [anime-offline-database de manami-project, edición 2026-27](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27), actualizada el 4 de julio de 2026. Se ofrece bajo ODbL 1.0 y DbCL 1.0. El texto de ambas licencias se incluye en [Resources/NekoIndex.LICENSE](Resources/NekoIndex.LICENSE). La base derivada, la transformación y el generador de vectores se incluyen en el código. No incluye vídeos, sinopsis de esa base ni archivos de imágenes. Ni el proyecto original ni sus fuentes avalan Neko.
- **Preparación**. `Tools/index.py` inspecciona 41.537 registros y conserva 35.784 tras filtrar títulos, estados y etiquetas. Normaliza nombres y traduce motivos a español. Son 197.691 pares de nombre e identificador, no títulos distintos. Se calculan 11.432 vectores para combinaciones únicas de géneros, motivos y temas. Varias obras comparten un vector y las que no tienen etiquetas útiles siguen siendo recuperables por título. No hay entrenamiento con historial personal.
- **Motor local**. `Knowledge.swift` serializa el acceso en un actor de Swift. Abre la base solo para lectura, sin servidor HTTP. Busca por alias y [FTS5](https://www.sqlite.org/fts5.html) con BM25. Si el sistema dispone de [NLEmbedding en español](https://developer.apple.com/documentation/naturallanguage/nlembedding) de la revisión y dimensión correctas, puede consultar vectores. Se conservan en el paquete como enteros de 8 bits. Se expanden a Float al solicitarlos y se normalizan. Accelerate calcula similitud coseno. Se liberan al cambiar de perfil, desconectar IA o iniciar el reproductor. Si falta el modelo quedan los nombres y las coincidencias de texto.
- **Orden**. En motivos explícitos, primero se exige coincidencia y después se ordena por indicios adicionales, metadatos, similitud y diversidad. En búsquedas abiertas se combinan posiciones de resultados por texto y vector. La mediana del archivo de referencia es un criterio de desempate de recuperación. Nunca se suma al promedio público. El perfil conserva exclusiones, formato, tiempos y progreso al seleccionar hasta cuatro propuestas.
- **Disponibilidad**. `knowledge.js` enriquece la portada con búsquedas agrupadas de hasta 96 nombres por llamada. La ampliación solicita hasta tres nombres de referencia por consulta a los catálogos generales. Para incorporar una ficha nueva exige identidad compatible y un episodio enumerado. No ofrece la ficha del índice como enlace. Las fuentes pueden fallar después. La ruta se resuelve en el momento de reproducir. `Atlas.swift` mantiene aparte una caché de tendencias. No se requiere un servicio de red privado.
- **Actualidad**. Con aprendizaje activo, un índice invertido temporal añade hasta 512 fichas generales de Explorar y detalles durante la sesión. Excluye búsquedas en bruto, reproductores y progreso. Se descarta al recargar, borrar el progreso, cambiar de perfil, cerrar la app o apagar el aprendizaje. Los catálogos en vivo siguen disponibles independientemente de la fecha de la base instalada.
- **Cambio de versión**. `ProfileStore.swift` limita la importación al perfil principal y deja de entregar registros históricos si hay una biblioteca unificada. `library.js` normaliza la entrada. Las listas vacías deliberadas tienen prioridad. Los marcadores originales se conservan al resolver una edición.

### Reconstrucción y comprobación

La app incluye el índice ya preparado. Para regenerar esta edición desde el código fuente necesitas Xcode con soporte de Natural Language, el modelo en español, Python 3 con FTS5 y zstd. Ejecuta `Tools/prepare-index.command` desde la copia de trabajo. También acepta la ruta al archivo comprimido original. El script verifica el SHA-256 del archivo de entrada, crea la base en una carpeta temporal, comprueba integridad y tamaños y sustituye el recurso del código fuente. No escribe en una app firmada. Ejecuta `Tests/Knowledge.command` y después `./build.command`. Para una edición diferente hay que verificar su procedencia, licencia y esquema y actualizar la versión y la huella de forma conjunta.

El archivo de distribución usa el modelo español de 640 dimensiones, revisión 1. Las pruebas de regresión comparan casos conocidos en ambos modos. Pueden cambiar con otra versión del conjunto de datos. La precisión general y la disponibilidad de cada vídeo no se infieren de esas pruebas.

## Uso de Mika

Con **⌘J** pide «Una película de aventura sin terror», pulsa **Comparar** y pregunta «¿Cuál de estas dura menos?». Prueba también «Tengo dos horas para una película» o «Quiero algo para desconectar». Las peticiones con límite de tiempo requieren duración conocida. En un episodio se compara el tiempo por episodio. Las fichas pueden contener datos incompletos.

### Decisiones de Mika

1. **Interpretación**. `mika.js` pide una decisión nueva a Apple Intelligence para cada turno del chat si la IA está activa y disponible. `Companion.swift` devuelve intención, nivel de razonamiento y modelo. Los datos personales se tratan en el Mac. En análisis de obras se incorpora la sinopsis pública cuando se identifica la edición. El filtrado de entradas y la cancelación ocurren antes de procesar un mensaje.
2. **Herramientas**. `Service/Director.swift` contrasta el plan con la pregunta original y las cuentas disponibles. `curator.js` usa el catálogo para calcular cifras, ordenar notas y validar títulos. Solo una orden explícita puede guardar una obra. Pulsa la etiqueta de la respuesta para comprobar qué modelo intervino. Si la IA está apagada o falla, la app identifica el modo de catálogo. Si falta el modelo local y hay una cuenta conectada, Mika puede analizar la pregunta con un proveedor habilitado.
3. **Vistas adaptativas**. El servidor elige una presentación a partir de la intención y de las fichas elegibles. `scenes.js` valida los datos en el cliente y crea una vista de perfil, búsqueda, similares, comparación, duración, selección, ficha individual, tendencias, guardados o progreso. Los resultados sin coincidencias permiten editar la pregunta. Los modelos no generan código ejecutable.
4. **Análisis ampliado**. En **Mi perfil → Mika y mi privacidad**, el interruptor **Análisis con cuentas conectadas** permite responder automáticamente con las cuentas disponibles. Al abrir el panel se indica qué proveedores están conectados. Las preguntas y fichas públicas aptas para ese análisis pueden generar cargos. Los favoritos, la actividad, el progreso y el historial de conversación se procesan en el dispositivo. Un rechazo explícito de Apple Intelligence evita transferir la petición a otro modelo.

### Claves y datos

- **Conectar Mika** permite pegar una clave en un campo protegido o elegir un archivo local UTF-8 de hasta 1024 bytes con una sola clave. Se rechazan enlaces simbólicos, archivos .env y ubicaciones identificadas como almacenamiento en nube. Al conectar una cuenta se guarda en el Llavero de este Mac y queda disponible para los perfiles de la instalación. En iPhone se separa por perfil. Las claves nunca se guardan en WebKit, en el historial ni en el paquete de la aplicación.
- También se reconocen las variables de proceso `NEKO_OPENAI_API_KEY` y `NEKO_ANTHROPIC_API_KEY` o sus equivalentes sin prefijo. Una aplicación abierta desde Finder puede tener un entorno distinto al de Terminal. Para utilizar archivos locales ya existentes consulta [las referencias de cuentas de Mika](Mika.md).
- Las consultas de interpretación y búsqueda por pistas usan `gpt-5.4` o `claude-sonnet-4-6`. Las lecturas de ficha usan `gpt-5.4-nano` o `claude-haiku-5-5`. Neko valida la respuesta, el modelo efectivo y la estructura. Si una cuenta falla por disponibilidad, transporte, saldo, acceso o salida inválida, puede probar la otra una sola vez. Esa consulta también puede generar cargos. Una cancelación o abstención explícita detiene el análisis. Se conservan hasta 32 resultados en memoria. **Olvidar claves de IA** desconecta las referencias, elimina las claves guardadas por Neko, vacía la caché y deja de usar las variables del proceso en esa sesión. Los archivos de origen y las variables del sistema permanecen intactos.
- Se usa `store: false` con OpenAI. Consulta las políticas de [OpenAI](https://developers.openai.com/api/docs/guides/your-data) y [Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) sobre retención. No pegues claves en el chat. El filtrado de texto no garantiza detectar todos los datos privados.

### Servidor de IA en el Mac

Al pedir una decisión de Mika, Neko inicia `Contents/Helpers/NekoService` dentro de su paquete firmado. El cliente y el servidor usan canales privados de entrada y salida. El servidor se inicia sin variables de entorno y sin puerto de escucha. Cada mensaje es una línea JSON limitada a 48 KiB. Se admiten `health`, `direct`, `analyze`, `lookup` y `reset`. La operación `direct` funciona sin credenciales. Los modos `route`, `present` y `select` resuelven el contexto de la conversación, la presentación y la selección del modelo respectivamente. La única operación con acceso a las API es `analyze`. Recibe por el canal privado la credencial y los datos autorizados para la ficha o la solicitud de análisis del chat. No pases claves por argumentos ni escribas mensajes de ese canal en logs.

Para lecturas de ficha, `Service/Director.swift` prioriza la caché y las cuentas disponibles. Con ambas cuentas, una sinopsis a partir de 550 unidades UTF-16 o una ficha con cinco o más géneros pasa a Claude Haiku 5.5. Las fichas más breves pasan a GPT-5.4 nano. La etiqueta **Lectura guardada** señala un resultado en caché. La preparación de índices por lotes utiliza [Node.js](Tools/README.md) y almacenamiento separado.

### Verificar la orquestación de Mika

Desde la raíz del proyecto, compila con `./build.command` y prueba las decisiones de la app con `python3 Tests/Director.py dist/Neko.app`. Las comprobaciones cubren selección, resolución de referencias y diseño, sin llamar a las API. La [prueba conversacional](Tests/MikaScenarios/README.md) ejecuta el chat mediante WebKit en modo producción con catálogo real y Apple Intelligence. Usa perfiles de prueba aislados y no requiere credenciales externas. Las sesiones de QA se lanzan con `python3 Tests/MikaScenarios/check.py --directory ../mika-verificacion --suite all`.

La instrucción «Guarda la segunda en mi lista» requiere una referencia inequívoca. Se evalúa con la numeración de las opciones y se comprueba antes si el título está guardado. La interpretación del modelo no puede ejecutar esa acción.

### Verificación con servicios reales

**Estas órdenes pueden generar cargos.** Usan preguntas y fichas públicas con cuentas reales. Las pruebas de la interfaz permiten sustituir las variables de entorno por las cuentas conectadas en este Mac añadiendo `--accounts` a `--live both`, `--live routing` o `--live recap`. Úsalas únicamente con una compilación de confianza.

```sh
./build.command
python3 Tests/ProvidersLive.py --live --app dist/Neko.app
python3 Tests/CloudUI/check.py --live both
python3 Tests/CloudUI/check.py --live routing --shots ../mika-nube
```

El modo `routing` comprueba el chat con preguntas sobre Frieren y Lain. El modo `recap` comprueba el resumen limitado al primer episodio de Frieren y su reutilización desde la caché.

- El primer verificador abre el servidor de la app compilada, comprueba salud y ausencia de entradas, solicita Haikyuu!! y exige HTTP 200, modelo efectivo, consumo, identificador de la petición y una lectura válida. Comprueba las dos entradas por separado con `lookup` y verifica que `reset` las borra. Usa `--provider openai` o `--provider anthropic` para acotar el gasto.
- El segundo compila una copia temporal con un dominio propio de preferencias. Comprueba la ruta de WebKit al servidor y los modelos de lectura con Barakamon y Naruto. Verifica que la aplicación no abra cuadros de diálogo y que se reutilicen los resultados sin otro envío.
- Con `python3 Tests/CloudUI/check.py --manage-keys` se comprueba que dos credenciales del entorno están disponibles y que **Olvidar claves de IA** las desactiva en esa sesión aislada. Sin argumentos se prueba el comportamiento sin cuentas conectadas.
- La validación de índices se explica en [Tools/README.md](Tools/README.md). Los tiempos y tokens dependen del contenido y el proveedor. Si se interrumpe el proceso tras autorizar un envío, consulta el panel del proveedor antes de repetirlo.

### Pruebas locales de regresión separadas

La orden `node --test Tests/*.test.cjs Tools/editorial.test.mjs` incluye controles de privacidad, continuidad y tarjetas. `Tests/Reason.command` comprueba la validación de preguntas y respuestas. `Tests/Episode.command` rechaza episodios y ediciones incorrectos, adelantos identificados y fechas futuras. `Tests/Panel/run.sh` verifica la lectura de archivos y las respuestas locales sin credenciales. Las pruebas con las cuentas reales se ejecutan aparte.

## Recomendaciones, análisis y vídeo

Por perfil, Mika ofrece cuatro pasos que puedes omitir o repetir desde **⌘⇧P → Configurar con Mika**. El modelo de Apple interpreta texto libre y la aplicación valida las propuestas contra el vocabulario de Neko. El cuestionario guarda los géneros, favoritos, exclusiones y formato elegidos tras confirmar. Una búsqueda de favoritos se hace por título. No se almacena el texto del cuestionario. El perfil ya creado conserva el resto de preferencias.

### Motor local

- **Atlas.swift** agrupa consultas simultáneas de tendencias mundiales de AniList y mantiene un índice parcial de hasta 24 obras en el Mac. Datos recientes durante una hora, revalidación de copias anteriores hasta un máximo de un día. Solo las coincidencias identificadas en la biblioteca se muestran. **Valoraciones en internet** también controla esta carga. La consulta de tendencias no incluye el perfil.
- **radar.js** cruza los resultados por identificador, nombre, formato, año, parte y temporada según disponibilidad y rechaza ambigüedades. Al abrir **Análisis de Mika**, el modelo recibe solo una sinopsis acotada y una lista de temas permitidos. La respuesta se reutiliza durante la sesión. Con un [índice editorial opcional](Tools/README.md) creado desde fichas suministradas, se puede mostrar una lectura de OpenAI o Anthropic identificada con su procedencia. Ninguna clave de IA forma parte de la aplicación.
- **taste.js** combina temas, formato, género, estudio y fecha de la actividad. Al terminar o avanzar cambia la señal. El peso de un registro con fecha es inversamente proporcional a 1 más su edad en días dividida por 60. Un primer episodio o película que se deja entre 60 segundos y el primer cuarto, con al menos un minuto de avance observado, solo resta peso si hay dos obras distintas del mismo género en 30 días y han pasado 48 horas o se retiraron de Seguir viendo. El ajuste de −1,75 nunca penaliza un género favorito o elegido y no oculta títulos. Desactivar el aprendizaje elimina estas señales. Reanudar sobrescribe el registro.
- **ratings.js** conserva la deduplicación de la nota general. Se calcula por separado la mediana de 3 a 8 notas de reseñas destacadas de AniList. Se usa el campo numérico [score de Review](https://docs.anilist.co/reference/object/review), sin cuerpos de reseñas. Las diferencias amplias entre esas puntuaciones atenúan el desempate por nota. El sistema nunca transforma la ausencia de datos en una mala calificación.
- **Reproducción** reutiliza el tiempo de preparación de una alternativa en Auto. Distingue inicios en frío de reanudaciones desde la reserva y cuenta pausas repetidas. Para cambiar por lentitud exige una alternativa con evidencia reciente de reproducción. Los controles manuales y los cambios por fallo se conservan. No hay una espera de IA en el reproductor. Las muestras históricas que no distinguían precarga caducan tras seis registros o siete días.

### Verificación específica

Ejecuta `Tests/Atlas.command` para probar caché, caducidad, filtros y límites de la API. `NEKO_ATLAS_LIVE=1 Tests/Atlas.command` incluye una consulta real. `Tests/Editorial.command` comprueba la importación. `node --test Tests/*.test.cjs Tools/editorial.test.mjs` prueba también los dos proveedores con respuestas simuladas. Las credenciales y opciones para procesar un lote propio se explican en [Tools/README.md](Tools/README.md). La simulación no requiere credenciales ni acceso a internet.

## Perfiles y Mika

Abre **Mi perfil** con **⌘⇧P** o pulsa tu avatar y elige tu nombre. El perfil principal usa directamente las listas, el progreso, la región y los ajustes que guardaste en versiones anteriores. En **Perfiles** puedes crear hasta ocho perfiles en total, cambiar entre ellos y editar el nombre, avatar y color. Para borrar un perfil secundario, cambia primero a otro, edita el que vas a borrar y confirma la eliminación. El principal siempre se conserva.

Cada perfil mantiene sus propios datos en este usuario de macOS. No hay cuenta en la nube, sincronización entre equipos, contraseña ni PIN. Quien tenga acceso a esta sesión de macOS puede cambiar de perfil. Los datos temporales de WebKit se limpian en cada cambio. El índice público de valoraciones y las cachés de catálogo se pueden reutilizar.

- La actividad cuenta los títulos de Mi lista, episodios y películas finalizados, títulos en curso y «Me gusta». Se basa en el historial disponible, incluidos los episodios compactados. Una serie puede tener episodios vistos y seguir en curso. Las estadísticas y Mika excluyen fichas +18. Los ajustes de reproducción y la biblioteca general mantienen su funcionamiento.
- Elige géneros y usa **Me gusta** o **No me interesa** desde las fichas o las tarjetas de Mika. Cada conjunto conserva hasta 200 elecciones recientes. Puedes revisarlas y quitarlas en **Mi perfil**. Descartar un título lo aparta de las recomendaciones. Sigue disponible al buscarlo y al consultar Mi lista. La fila personalizada aparece en Inicio cuando hay coincidencias.
- **⌘J** abre Mika. Prueba «Algo como Naruto», «Solo películas», «Otra de menos de dos horas», «Busca Frieren», «Analiza mis gustos» o «¿Qué puedo seguir viendo?». La conversación presenta hasta cuatro coincidencias por turno. Abre una ficha pulsando su portada o título. El botón **Más como este** usa la referencia de la propia ficha.
- En **Mika y mi privacidad** se pueden apagar por separado el aprendizaje a partir de Mi lista y el progreso, la IA local y el guardado de la conversación. Los tres controles vienen activos. Apagar el aprendizaje conserva las elecciones explícitas. El chat guarda los últimos 12 intercambios del perfil. Desactiva el guardado para eliminar esa copia y pasar a una sesión temporal que se borra al cerrar el panel. Vaciar el chat y borrar el progreso son acciones independientes.
- La inferencia utiliza [Foundation Models de Apple](https://developer.apple.com/documentation/foundationmodels/generating-content-and-performing-tasks-with-foundation-models) en equipos compatibles con macOS 26 o posterior y Apple Intelligence disponible en español. Si falta el modelo o hay un error, siguen funcionando los comandos, el análisis y la clasificación local en modo catálogo. La barra de cada respuesta identifica el modo que se usó. No hacen falta claves.
- Apple Intelligence recibe en el Mac la pregunta con contexto breve del perfil y de la conversación. Una consulta externa confirmada incluye la pregunta actual y las referencias públicas mostradas. Neko no adjunta el historial ni el perfil. Para buscar, las fuentes de catálogo pueden recibir un título, filtros de género o formato e identificadores de fichas. Se rechazan algunos patrones de información sensible antes de procesar el mensaje. Evita escribir datos personales en el chat. Una respuesta generada puede equivocarse. Los resultados corresponden a una muestra del catálogo y la disponibilidad de vídeo se comprueba al reproducir.

### Cómo se personaliza

`ProfileStore.swift` separa las preferencias por identificador estable y `Browser.swift` rechaza mensajes de sesiones antiguas. `Companion.swift` usa una sesión efímera y [generación estructurada](https://developer.apple.com/documentation/foundationmodels/generating-swift-data-structures-with-guided-generation). El modelo propone la intención y los filtros. El texto generado no crea fichas, ejecuta comandos ni decide direcciones de vídeo. `curator.js` consulta las fuentes existentes, valida las coincidencias y cancela la presentación de resultados al cambiar de perfil. `studio.js` muestra los controles y la conversación.

`taste.js` aplica pesos transparentes. Un género elegido aporta 8 puntos. Por título cuenta una sola señal, con prioridad para «Me gusta» (6), Mi lista (3) y después el historial (hasta 3 según avance y antigüedad). La clasificación también tiene en cuenta el estudio, la relación con la ficha de referencia y la diversidad. Descarta próximos estrenos conocidos y exige duración verificable cuando limitas los minutos. Las preferencias se recalculan a partir de tu actividad y se pueden corregir. No se entrena un modelo con tu biblioteca.

## Valoraciones

En la ficha, pulsa la estrella bajo los controles para comparar las notas y los votos publicados. Pulsa de nuevo o usa **Esc** para replegar el desglose. Las consultas se hacen en segundo plano y no intervienen en el orden de los servidores de vídeo.

- **Nota Neko** convierte las puntuaciones a una escala de 10 y calcula la media aritmética de las fuentes comparables. Cada una aporta el mismo peso. Con una sola nota se muestra su valor. Los recuentos se presentan por separado ya que una persona puede votar en varios sitios.
- Las fichas de JKAnime se leen sin mezclar sus «me gusta» con la puntuación. Cuando JKAnime muestra exactamente la misma cifra que MyAnimeList o su copia de catálogo y carece de recuento de votos, se considera repetida. Es una regla de deduplicación y dos puntuaciones independientes podrían coincidir. AnimeAV1 y HentaiLA muestran notas de MyAnimeList. TioAnime puede aportar un identificador aunque no publique una puntuación. Hentai.tv muestra una media de los episodios con nota.
- Neko usa los identificadores disponibles, título, año y formato para evitar cruces ambiguos. [AniList](https://docs.anilist.co/reference/object/media) aporta su media ponderada sobre 100. La consulta de [MyAnimeList mediante Tenrai](https://api.tenrai.org/documentation) usa el identificador numérico verificado. [Tenrai](https://api.tenrai.org/faq) es un intermediario independiente y las cifras pueden tener demora.
- [IMDb](https://data.imdb.com/non-commercial-datasets/) aporta la nota ponderada y los votos de la serie completa o la película. Neko cruza los identificadores en el Mac mediante [Fribb](https://github.com/Fribb/anime-lists). Si el título indica una temporada o parte, o varias entregas comparten la misma serie de IMDb, su nota se muestra como referencia y queda fuera del promedio. La ausencia de datos nunca se transforma en un cero.
- **Preferencias → Valoraciones en internet** viene activado. Al desactivarlo se mantienen las notas que ya aparecen en las fichas de los catálogos. Las consultas de disponibilidad de Crunchyroll siguen funcionando de forma independiente. Las fichas +18 se limitan a las notas de sus catálogos.
- La primera consulta de IMDb descarga dos índices de unos 15 MB en total. La app guarda una selección reducida en la caché del Mac durante 24 horas. Si la actualización falla, admite una copia de hasta siete días. El índice no contiene tu historial ni se distribuye con la aplicación. Esta función está destinada al [uso personal no comercial](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX).

Information courtesy of IMDb (https://www.imdb.com).

## Seguir viendo

**Preferencias → Precarga de vídeo** está activada de forma predeterminada. Puede usar más datos. Desactívala si prefieres que el vídeo empiece a cargarse al abrir el reproductor. El avance automático y el historial se configuran por separado para cada catálogo.

- Con **Reproducir el siguiente** activo, Neko puede adelantar la búsqueda de enlaces durante los últimos 42 segundos. En los últimos 38 evalúa cuánto vídeo queda cargado sin huecos y a qué ritmo se agota. Si hay margen, prepara el siguiente en pausa y sin sonido con la selección habitual de calidad e idioma.
- Neko retira el visor de reserva si hay riesgo de agotar el búfer. Puede reutilizar la selección del episodio sin repetir la búsqueda. Después de una retirada por riesgo, espera a tener cargado el final antes de volver a preparar vídeo. Al pausar o buscar otro instante se vuelve a evaluar la posición.
- El modo de datos reducidos y las redes que macOS marca como costosas suspenden la preparación especulativa. El interruptor del perfil y la reproducción solicitada se mantienen. Pulsa **I** para consultar los segundos disponibles a la velocidad actual. Son una estimación del visor y pueden actualizarse por bloques.
- El aviso de los últimos seis segundos se ajusta a la velocidad de reproducción. Pulsa **Esc** o **Cancelar** para quedarte en el episodio. Al llegar al final real, Neko pasa al siguiente sin otra cuenta atrás. Las películas de un solo archivo terminan en su ficha de cierre.
- Si está activo **Recordar el progreso**, al salir del reproductor a mitad de un vídeo compatible se conserva la sesión pausada hasta 90 segundos. Pulsa **⌘⇧S** o **Continuar** para recuperarla. Al abrir Neko puede preparar el último vídeo pendiente de anime en Inicio. Para otros títulos se adelanta la carga al situar el puntero o el foco sobre una opción de reanudación.
- Hay una sola reserva de vídeo. Se libera al cambiar de vídeo, ocultar la ventana, perder la conexión, borrar el progreso o desactivar la opción. La preparación no actualiza el historial. Si el visor carece de controles compatibles, la conexión es lenta o WebKit descarta los datos, el arranque puede tardar. La reserva temporal requiere conexión. Para conservar un archivo utiliza Descargas.

## Películas y especiales

En **Explorar → Formato → Películas** puedes buscar una película. También puedes pegar la dirección de su ficha o vídeo con **⌘K**.

- La ficha muestra el póster original, el título alternativo cuando se conoce, el año, la duración, la sinopsis, los géneros y el estudio si están disponibles. Al abrir una recomendación puedes regresar con **Volver**.
- **Ver película** abre el reproductor de Neko. Con el historial activo, **Continuar** recupera la posición guardada. El botón a su derecha permite **Ver desde el principio**. El ojo marca la película como vista y la marca deshace esa decisión. Al terminar puedes volver a la ficha o repetirla.
- **Termina a las…** estima la hora local de fin a partir del tiempo pendiente y la velocidad elegida, sin contar pausas ni esperas de red. La duración de la ficha se sustituye por la del archivo cuando está disponible. Si falta una duración fiable, la hora se omite.
- Las películas divididas se navegan por **Partes**. Los especiales, cortos y OVAs de una sola pieza usan la ficha individual cuando el formato y la cantidad de vídeos lo confirman y no figuran en emisión. Las series de televisión conservan su navegación aunque solo se haya publicado el primer episodio.
- La opción de Crunchyroll sigue siendo voluntaria. Un título sin copias locales conserva su ficha. Si el catálogo no confirma un vídeo, Neko evita crear un primer capítulo ficticio.

## Listas continuas

- En **Explorar** y **Buscar**, desplázate hacia abajo. Cuando te acercas al final, Neko pide los siguientes resultados. La flecha flotante vuelve al inicio. Si falla una carga, puedes pulsar **Reintentar** sin perder el tramo anterior.
- En **Episodios**, sigue bajando o escribe el número en **Ir al episodio** y pulsa Retorno. **Primeros** y **Últimos** saltan al principio y al final de la lista. Al abrir un enlace a un episodio lejano, Neko va al tramo correspondiente.
- En **Inicio** se preparan las tarjetas de las filas cercanas. **Novedades**, **Mi lista** y **Relacionados** también crean las tarjetas según el desplazamiento. Estas vistas terminan cuando se agotan los datos disponibles.

### Cómo se controla la carga

**Catálogo.** Cada fuente conserva el punto hasta el que ha respondido. Las consultas iguales en curso se comparten. Explorar y Buscar pueden reutilizar hasta 18 respuestas recientes durante 30 segundos. La comprobación de las copias para reproducir consulta de nuevo el catálogo. Los títulos ya mostrados se comparan con los siguientes para evitar duplicados. Si llega otra fuente al empezar, se intercala en la primera tanda mientras el usuario continúa arriba y sin enfocar una tarjeta. Durante la lectura se añade al final.

**Navegación.** Al cambiar de consulta o filtro se descartan las respuestas anteriores. Se conservan hasta tres estados recientes de Explorar en memoria para volver de una búsqueda. La lista activa conserva los metadatos de los resultados recorridos. Una sesión muy larga puede aumentar el uso de memoria.

**Interfaz.** La cuadrícula mantiene la altura de las filas y dibuja la zona visible más dos filas a cada lado. Al cambiar el tamaño de la ventana intenta conservar la posición de lectura. La ficha de episodios da prioridad a la zona visible, pide hasta dos bloques simultáneos y retira los antiguos de su caché local cuando supera ocho, salvo los necesarios para la vista. Algunos catálogos entregan el índice completo en su ficha. Desplazarse no inicia la reproducción.

## Catálogos y reproducción

Neko combina cinco catálogos y una selección de siete canales en Inicio, Novedades y la búsqueda. Al pulsar **Reproducir** elige automáticamente la copia. La única salida al navegador es una acción explícita de Crunchyroll. Los canales se reproducen dentro de la aplicación. Las listas y recopilaciones de varios episodios se mantienen independientes del historial por capítulo.

Neko agrupa las coincidencias por título, nombres alternativos, año, formato, temporada, parte y número de episodio. Antes de sustituir una copia comprueba las fichas y la numeración disponible. Los episodios que faltan se integran en la lista normal cuando hay una coincidencia verificada. Los resultados ambiguos quedan separados.

Puedes pulsar el ojo de un episodio para marcarlo como visto y la marca para deshacerlo. Si ya habías empezado el episodio, recuperas el punto donde lo dejaste. El historial debe estar activado para ese contenido. Usa el reloj de la barra o **⌘⇧S** para continuar el último episodio pendiente.

## Ver anime

1. Abre **Neko.app**. En la barra superior puedes volver a **Inicio**, filtrar el catálogo en **Explorar**, consultar **Novedades** o abrir **Mi lista**. Para buscar por título, pulsa **⌘K**.
2. En la portada, pulsa **Reproducir** para empezar la serie destacada o **Continuar** para retomarla. Si prefieres elegir un capítulo, abre **Episodios**. En una serie larga, escribe el número y pulsa Retorno.
3. En el engranaje puedes cambiar la prioridad de reproducción, el idioma y la velocidad cuando estén disponibles. Neko se ocupa de la conexión.
4. Vuelve a **Inicio → Seguir viendo** para retomar un episodio. Cuando solo hay una o dos series pendientes, aparecen en una fila compacta. Neko guarda el progreso cuando el servidor le permite leer la posición del vídeo.

En una serie, **Seguir viendo** y la ficha usan el siguiente episodio conocido al terminar el anterior. Quitar una tarjeta de la fila conserva el historial de la serie. Volver al segundo cero de forma explícita permite reiniciar ese episodio. Para borrar el progreso de todas las fuentes, incluido el de versiones anteriores, abre **Preferencias → Borrar progreso** y confirma. Se conservan Mi lista y los ajustes.

Si pegas la dirección de un episodio, **⌘R** conserva el capítulo. **Esc** cancela una consulta pendiente. En series con saltos en la numeración, la búsqueda por número utiliza los capítulos publicados.

## Calidad y estabilidad

Abre una película o un episodio y pulsa **I**, el engranaje o el indicador de resolución. Una lectura de 1080p indica la altura de imagen recibida. **Arranque** mide desde que Neko empieza el intento de reproducción hasta que el vídeo avanza. **Búfer** muestra cuántos segundos seguidos hay cargados por delante. **Cortes** cuenta las esperas de al menos 350 ms después del arranque, excluyendo las pausas y los saltos manuales. Pasa el cursor por la cifra para ver su duración total.

- **Auto** es la opción inicial. Entre los servidores compatibles con el reproductor de Neko, favorece la resolución más alta que resulte estable. También considera el tiempo de arranque y los fallos recientes.
- **Calidad** da más peso a la resolución. **Fluidez** favorece la continuidad y el tiempo de arranque. La preferencia se guarda en este Mac.

Las copias de cada vídeo se consultan en paralelo. En películas completas, Auto favorece la ruta de JKAnime frente a visores de terceros sin mediciones previas. Las mediciones reales de calidad, carga y estabilidad tienen prioridad sobre ese valor inicial. Para recuperar una reproducción se evitan los cambios entre una película de un solo archivo y una edición dividida en partes. Si una está disponible y quedan otras pendientes, el margen normal para compararlas es de 480 ms en Auto, 110 ms en Fluidez y 950 ms en Calidad. Si falta el idioma elegido, Neko puede esperar algo más antes de iniciar la reproducción. Estos márgenes corresponden a la selección. El tiempo para obtener los primeros fotogramas depende del vídeo y la conexión.

Neko compara la altura del vídeo, el arranque, el tiempo en espera, los errores recientes y los fotogramas perdidos cuando hay suficientes mediciones. En un primer intento la calidad es una estimación. Si la reproducción falla, intenta recuperar el mismo episodio e idioma y conservar la posición. Descarta enlaces repetidos y no abre el navegador ante un fallo. Los cambios de prioridad se aplican a la siguiente conexión.

Neko puede guardar en memoria los datos y enlaces de hasta tres episodios durante 90 segundos. La reserva de vídeo es independiente. El indicador **Listo** requiere al menos dos segundos continuos de reproducción a la velocidad elegida en la posición de inicio. Si hay menos, todavía puede aprovechar la sesión al terminar el vídeo actual. [WebKit](https://webkit.org/blog/7734/auto-play-policy-changes-for-macos/) aplica restricciones a la reproducción automática. La [precarga](https://web.dev/articles/fast-playback-with-preload) es una indicación para el navegador y la disponibilidad se verifica con los [intervalos ya cargados](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/buffered). Los visores integrados de YouTube y algunos de Hentai.tv ofrecen controles propios y pueden limitar la medición, los atajos o el seguimiento del progreso.

## Crunchyroll en Colombia

Inicio conserva **Seguir viendo** en primer lugar. Debajo aparece **También en Crunchyroll**. Las tarjetas de esa fila abren la ficha de Neko. La insignia T1 se refiere únicamente a la primera temporada consultada. En Mi lista y en Explorar sin orden manual, las coincidencias regionales reciben prioridad. En una búsqueda, el título exacto conserva la precedencia. El resto de títulos, la cronología de Novedades y el Top mantienen sus criterios.

**Reproducir**, **Continuar** y los botones de episodio usan el reproductor de Neko. **Ver en Crunchyroll** abre la página oficial en tu navegador predeterminado. El acceso por suscripción y el progreso allí dependen de la cuenta en ese navegador. Neko no lee credenciales de Crunchyroll, no abre otra aplicación por un fallo de servidor y no cuenta una visita como episodio visto.

En **Preferencias** puedes cambiar Colombia por otra región o desactivar **Priorizar en el catálogo**. El cambio conserva las fichas, las fuentes y los enlaces. Si se escoge otra región sin datos verificados, se retira la prioridad colombiana. Consulta la [selección regional y sus fuentes](Colombia.md).

La selección inicial incluye 12 primeras temporadas consultadas el 26 de diciembre de 2026. La prioridad de esos datos caduca a los 45 días y se conservan los enlaces a la serie. Al abrir otras fichas de anime, Neko consulta el título en AniList para buscar enlaces que correspondan a la edición. Esa consulta se ejecuta en segundo plano. Un enlace de AniList por sí solo no confiere prioridad regional. HentaiLA y Hentai.tv quedan fuera de las consultas automáticas a AniList y TMDB.

### Actualización regional opcional

Si se proporciona una credencial de lectura de TMDB al proceso de Neko mediante la variable de entorno `TMDB_READ_TOKEN` o `TMDB_API_KEY`, la app consulta la disponibilidad de series de televisión al abrir sus fichas. Sin credencial, se omite esa consulta y la selección colombiana incluida sigue funcionando durante su vigencia. Neko comprueba el título, el año de estreno y la temporada. Solo una oferta de suscripción directa de Crunchyroll da prioridad. No se incluye el canal de Amazon. Las coincidencias en vivo se conservan en memoria durante una hora. El orden se actualiza al volver a cargar las vistas, sin mover tarjetas mientras se navega. Ninguna clave de TMDB se almacena en el proyecto ni se comparte con WebKit.

Las ofertas provienen de JustWatch. [Documentación de TMDB por temporada](https://developer.themoviedb.org/reference/tv-season-watch-providers). This product uses the TMDB API but is not endorsed or certified by TMDB.

## Búsqueda y enlaces

Pulsa **Ampliar búsqueda** para consultar nombres alternativos con AniList. Los resultados integrados se conservan. Si otra ficha solo tiene un enlace de Crunchyroll, Neko comprueba de nuevo si hay episodios internos antes de ofrecer la acción externa principal. Una ausencia de resultados internos no prueba que los derechos sean exclusivos. Abrir Crunchyroll requiere un clic y no marca el episodio como visto.

Puedes guardar fichas internacionales en **Mi lista**. Cuando aparece una coincidencia local inequívoca, Neko actualiza el marcador conservando el original.

## Recorrer Inicio

La portada combina fotogramas del catálogo y el póster de cada serie. El selector tiene una barra por serie. Pulsa una barra para ir directamente a ese título o usa las flechas para pasar al anterior o al siguiente. También puedes cambiar de destacado deslizando dos dedos en horizontal sobre la portada. El botón de pausa detiene la rotación automática de la portada. Vuelve a pulsarlo para reanudarla.

La rotación espera mientras consultas una ficha, usas los controles del destacado o bajas por el catálogo. Cuando vuelves, la barra continúa desde el punto en que se detuvo.

Desliza dos dedos en horizontal sobre el trackpad para recorrer una fila o pulsa las flechas junto a su título. En **Últimos episodios**, cada tarjeta abre el capítulo indicado. Al salir del vídeo, Neko vuelve a la tarjeta de origen y actualiza su barra de progreso. Si entraste desde una ficha, se resalta el último episodio abierto.

## Sorpréndeme

Pulsa el dado de la barra superior para descubrir un título. Si tienes gustos configurados, se priorizan las recomendaciones de tu perfil y se verifica la ficha y su lista de episodios o películas. Usa **Otra serie** para cambiar de propuesta y **Anterior** para recuperar la que acabas de dejar. Durante la búsqueda, Esc cancela el cambio. Cuando la ficha ya está abierta, Esc la cierra y devuelve el foco al dado.

Puedes guardar la serie en **Mi lista**, elegir un episodio o continuar por donde te quedaste desde esa misma pantalla.

Para ver las acciones de una tarjeta, pasa el cursor por encima o enfócala con el teclado. El icono de lista con un **+** añade la serie a **Mi lista**. Vuelve a pulsarlo para quitarla. Al volver con Esc desde otra sección o al cerrar una búsqueda, se recupera la posición de lectura de la página y de sus filas.

| Tecla en una tarjeta | Acción |
| --- | --- |
| ← · → | Pasar a la tarjeta anterior o siguiente de la fila |
| ↓ | Enfocar la primera acción de la tarjeta |
| ↑ | Volver de las acciones a la tarjeta |

## Un solo catálogo

Inicio, Explorar, Novedades, Mi lista y Seguir viendo combinan las fuentes disponibles. El Top usa la clasificación de JKAnime. Los filtros por inicial, género y año se comparten cuando hay datos compatibles.

Si una fuente tarda o falla, puedes seguir navegando en las demás. El indicador junto al avatar avisa cuando el catálogo está incompleto. Pulsa **⌘R** para actualizarlo.

HentaiLA y Hentai.tv están reservados para mayores de 18 años. Los títulos +18 aparecen en las mismas filas desde el inicio, con su nombre y una tarjeta tipográfica. **Preferencias → Mostrar imágenes +18** activa las imágenes de esos catálogos durante la sesión. Al cerrar y abrir la aplicación se vuelven a ocultar. El catálogo usa los títulos, etiquetas y sinopsis para limitar los resultados a obras sobre adultos. La información puede estar incompleta y el filtro puede omitir series.

Puedes pegar un enlace de una serie o episodio de los cinco catálogos web en **⌘K** y pulsar Retorno. Al reconocer un episodio Neko abre su ficha y lo resalta. Pulsa **Reproducir** para verlo.

Neko importa las listas anteriores. Las ediciones verificadas comparten el progreso. Una coincidencia de identificadores en dos catálogos distintos por sí sola no basta para unir series. El historial está activado de forma predeterminada en el reproductor de Neko. En las preferencias puedes cambiar por separado los ajustes de anime y contenido +18. El avance automático de contenido +18 empieza desactivado. El botón **Borrar progreso** elimina el historial de la biblioteca unificada.

## Preferencias y atajos

El avatar del gato abre las preferencias de animación, rotación de destacados, precarga de vídeo, valoraciones, reproducción automática, progreso y filtrado. Desactivar **Recordar el progreso** conserva el historial anterior. Para eliminarlo, pulsa **Borrar progreso** y confirma.

Si desactivas el avance automático o cancelas el aviso durante los últimos seis segundos, al terminar el capítulo podrás pasar al siguiente o repetir el que acabas de ver. Al final de la serie puedes consultar los episodios o repetir el último.

| Atajo | Acción |
| --- | --- |
| ⌘1 · ⌘2 · ⌘3 | Inicio, Explorar y Mi lista |
| ⌘⇧S | Continuar viendo |
| ⌘⇧M | Entrar o salir del mini reproductor |
| ⌘⇧E | Mostrar u ocultar el panel de escritorio |
| ⌘4 | Novedades |
| ⌘K | Buscar |
| ⌘D | Guardar o quitar de Mi lista |
| ⌘R | Actualizar |
| ⌘, | Preferencias |
| ⌘⇧P | Mi perfil |
| ⌘J | Preguntar a Mika |
| Espacio o K | Reproducir o pausar |
| J o ← · L o → | Retroceder o avanzar 10 segundos |
| ↑ · ↓ · M | Subir o bajar el volumen y silenciar |
| P · N | Episodio anterior y siguiente |
| I | Consultar resolución, arranque, búfer, cortes y prioridad |
| F o ⌘T | Alternar pantalla completa durante la reproducción |
| Esc | Cancelar la selección o el avance automático, cerrar el panel, salir de pantalla completa o volver |

## Datos y protección

La interfaz local presenta el catálogo, las fichas y el reproductor sin comentarios. WebKit aplica filtros contra dominios publicitarios conocidos y bloquea las ventanas emergentes. El filtro estricto limita además los scripts externos en las páginas de episodios. Desactivarlo conserva el bloqueo básico.

La lista, el progreso y las preferencias se guardan en el Mac. Las cookies usan una sesión temporal. Se consultan los cinco catálogos web al iniciar y se envían los términos de búsqueda a esos servicios. El índice de canales se filtra en el Mac. Al abrir una ficha de anime también se busca la misma edición en los demás catálogos de anime. Los enlaces directos se consultan en su fuente de origen. Los servidores de reproducción reciben las solicitudes necesarias al abrir un episodio. Neko no modifica los navegadores ni la red del Mac.

Algunos proveedores externos utilizan sus propios controles y limitan los atajos, la velocidad, la reproducción automática o la reanudación. La disponibilidad de los episodios y los idiomas depende de cada servidor. Pueden aparecer anuncios integrados en el vídeo o servidos desde dominios nuevos.

Los datos de rendimiento se guardan por fuente, idioma y servidor, sin nombres de series ni direcciones de vídeo. Se utilizan las seis muestras más recientes por ruta durante siete días. **Preferencias → Restablecer ajustes de conexión** permite borrarlas sin afectar a la lista ni al progreso. Neko comparte solicitudes de metadatos en memoria y deja que el reproductor gestione los segmentos de vídeo. No instala servicios de red.

Al abrir una ficha, Neko puede enviar su título a AniList. Las consultas de AniList se conservan en memoria hasta cinco minutos. Las notas de Tenrai se conservan en memoria durante diez minutos. Al abrir un marcador internacional, Neko consulta el título en los catálogos de anime. Durante la sesión se recuerda también la altura de imagen por serie para distinguir ediciones con distinta resolución. Esa asociación no se escribe en disco.

## Compilar

Consulta [Arte.md](Arte.md) para conocer las decisiones de diseño, las animaciones y los recursos editables.

Usa Xcode o sus herramientas de línea de comandos con el SDK de macOS. Desde la carpeta del proyecto ejecuta lo siguiente.

```sh
./build.command
open dist/Neko.app
```

La aplicación usa SwiftUI y WebKit, sin paquetes externos. La firma local no incluye notarización para distribución. El icono se genera en la carpeta Icon con `swift NekoIcon.swift`. Para actualizarlo, copia `Neko.icns` a Resources antes de recompilar.

En [Arte.md](Arte.md) se describen las imágenes de los proveedores, el logotipo, los iconos y el movimiento de la interfaz.

- `Sources` contiene la ventana, la navegación nativa, el almacenamiento y la configuración de WebKit.
- `Resources/shell.html`, `app.js`, `app.css` y `base.js` componen la interfaz. `catalog.js` coordina los adaptadores `data.js`, `extra.js`, `hl.js`, `ht.js` y `channels.js` para el catálogo común de `catalog.js`. Las peticiones al segundo catálogo pasan por `Sources/Source.swift`.
- `Resources/cinema.js` comparte los textos, el progreso y la hora de fin entre las tarjetas, la ficha y el reproductor. `cinema.css` contiene el diseño de la ficha de cine. `Catalog.presentation` determina la presentación con los metadatos de la obra y la cantidad verificada de vídeos.
- `Resources/grid.js` mantiene las cuadrículas, la posición de lectura y la navegación por teclado. `Catalog.feed` en `Resources/catalog.js` gestiona la carga progresiva y la integración de resultados tardíos.
- `Resources/plan.js` y `routing.js` seleccionan la reproducción y gestionan los reintentos entre catálogos.
- `Resources/player.js`, `player.css`, `remote.js` y `embedded.css` gestionan el reproductor.
- `Resources/filters.json` contiene los dominios y selectores del filtro. Recompila después de editar el proyecto.

## Pruebas de integración

Ejecuta `Tests/ProfileStore.command` para validar directorio y aislamiento en un dominio de prueba. `Tests/Companion.command` prueba la validación local. `NEKO_AI_LIVE=1 Tests/Companion.command` requiere el modelo disponible y añade consultas sintéticas y cancelación. `node --test Tests/*.test.cjs` incluye las pruebas de preferencias y del asistente. `Tests/Library/run.sh` prueba también el perfil y el chat en WebKit sin depender del modelo.

`Tests/Availability.command` comprueba el comportamiento sin credenciales y con respuestas simuladas de TMDB. No usa claves reales. Los binarios compilados con `NEKO_TEST=1` ignoran las credenciales de TMDB.

Ejecuta `Tests/IMDb.command` y `Tests/MyAnimeList.command` para verificar las respuestas, las coincidencias y la caché con datos simulados. `NEKO_IMDB_LIVE=1 Tests/IMDb.command` comprueba también las descargas reales. Las pruebas de `Tests/Library/run.sh` incluyen el panel de notas, respuestas tardías y el ajuste de privacidad.

Las pruebas locales de caché, selección de servidores y coincidencia de títulos se ejecutan con `node --test Tests/*.test.cjs` y no necesitan conexión. Usa `Tests/Playback/run.sh` para comprobar el reproductor en WebKit con vídeos simulados, cambios de idioma, interrupciones y recuperación automática.

Ejecuta `node --test Tests/Feed.test.cjs` para verificar los lotes, la caché y la deduplicación. Las pruebas de WebKit incluyen un catálogo con errores de red simulados, la llegada tardía de dos fuentes, una serie de 1.000 episodios y dos tamaños de ventana con 558 títulos.

Usa `node --test Tests/Cinema*.test.cjs Tests/Plan.test.cjs` para comprobar formatos, copias, horarios y prioridades. En WebKit, `Tests/Library/cinema.js` verifica la ficha y la navegación y `Tests/Playback/run.sh` simula las distintas formas de cierre del reproductor.

Usa `Tests/Library/run.sh` para comprobar la biblioteca, las fichas, los enlaces, las preferencias y los atajos con datos simulados en WebKit. Ejecuta `Tests/Native.command` para verificar el almacenamiento, la navegación y la recuperación del proceso web en un entorno aislado. Estas pruebas se ejecutan en macOS con las herramientas de línea de comandos de Xcode.

`Tests/Channels/run.sh` verifica la interfaz de canales sin conexión. `NEKO_CHANNELS_PLAY=1 Tests/Channels/run.sh` añade reproducción real silenciada, reanudación y cierre.

Las siguientes pruebas usan el catálogo en vivo y preferencias separadas. La aplicación de prueba se cierra al terminar y muestra los resultados en la terminal.

```sh
NEKO_TEST=1 ./build.command dist-pruebas
dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

Para comprobar también la reproducción durante unos segundos con el sonido silenciado, ejecuta el siguiente comando. El resultado depende de la disponibilidad del servidor en ese momento.

```sh
NEKO_PLAY=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

Añade `NEKO_PLATFORMS=1` al comando anterior para comprobar también las coincidencias y los enlaces de episodios de AniList con Naruto, sin abrir las plataformas.

Para comprobar la integración de los catálogos, la búsqueda de HentaiLA, la biblioteca, la migración, el progreso simulado y las direcciones de los reproductores sin iniciar vídeo ni solicitar portadas de esa fuente, usa este comando en la versión de pruebas.

```sh
NEKO_HL=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

Para reproducir la comprobación específica de **Kanojo no Tomodachi**, ejecuta el siguiente comando con conexión a internet. La prueba busca la serie en JKAnime, verifica el arranque en Neko de los episodios 1 a 11 silenciados, salta al final del 11 y comprueba la transición al 12. Con la ventana visible debe aparecer la cuenta atrás. En segundo plano debe quedar detenida y la prueba pulsa **Ver ahora**. Registra la resolución observada en cada caso. Una resolución más baja no impide comprobar el arranque. La prueba no evalúa la estabilidad de un episodio completo.

```sh
NEKO_KANOJO=1 dist-pruebas/Neko.app/Contents/MacOS/Neko -ApplePersistenceIgnoreState YES
```

## Verificación del búfer en 9.2

El control de precarga está en `Resources/routing.js` y recibe los segundos ya ajustados a la velocidad. Cuando el final sigue sin cubrirse, la reserva requiere 12 s iniciales, 18 s después de un corte y el final completo después de dos. Se retira por debajo de 7 s o si la caída observada durante 4 a 7 s proyecta un riesgo de interrupción. Son parámetros de la política, no mediciones de ancho de banda. La decisión se reevalúa con el vídeo. Los enlaces se adelantan a partir de 4 s de margen o cuando ya se puede preparar el vídeo.

El reproductor solo anticipa el cambio de ruta por esperas repetidas con una alternativa ya probada, dentro del mismo idioma y sin repetir una ruta fallida. Tras dos esperas de al menos 1,5 s en un minuto, la tercera puede activar la recuperación después de 4 s si queda menos de 1 s en el búfer y el tiempo histórico de arranque de la alternativa cabe en la espera. En Calidad, el cambio anticipado requiere una resolución media igual o superior. Un salto bloqueado tiene su propio plazo visible de 18 s. Las rutas sin acceso al vídeo conservan los controles del proveedor.

Para comprobar la lógica ejecuta `node --test Tests/Streaming.test.cjs Tests/Plan.test.cjs Tests/RemoteHold.test.cjs Tests/Tuning.test.cjs`. Las pruebas de `Tests/Playback/run.sh` reproducen eventos controlados en WebKit sin contactar con catálogos externos. Las mediciones de transporte y de reproducción con vídeo sintético se entregan en un paquete separado con los scripts para repetirlas.

Fuentes de implementación y límites del reproductor

- [WebKit y los rangos de vídeo comunicados por HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges)
- [Señal de precarga del elemento de vídeo](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preload)
- [Política de red de macOS](https://developer.apple.com/documentation/network/nwpath)
- [Combinación de respuestas HTTP parciales](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.7.3)
- [Transmisión adaptativa HLS](https://developer.apple.com/streaming/)
