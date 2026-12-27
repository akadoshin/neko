# Verificación del inicio personalizado

Desde la carpeta de Neko en un Mac con las herramientas de Xcode y acceso a la red, el siguiente comando produce las mediciones y capturas en un directorio nuevo fuera del código.

```sh
python3 -B Tests/Home/check.py ../prueba-inicio --runtime ../compilacion-inicio
```

Con Apple Intelligence disponible se puede exigir su participación en todos los perfiles con señales válidas y asistencia activada añadiendo `--require-apple`.

Para comparar la misma selección con una copia de 8.4 se puede añadir `--source /ruta/al/codigo/8.4 --baseline`. Para acotar el recorrido se puede usar `--profiles fantasia romance cine`. El parámetro opcional `--runtime` conserva los ejecutables Swift correspondientes a las fuentes y la versión de compilador. Los recursos de la aplicación siempre se vuelven a copiar y firmar.

La prueba usa WebKit, el puente nativo y el catálogo en vivo. Crea un paquete temporal con identificador nuevo y ocho perfiles sintéticos, y cambia entre ellos desde el panel. Se utiliza el mismo almacenamiento efímero de WebKit que en la aplicación. Al terminar se elimina el dominio temporal de preferencias. El entorno de lanzamiento omite credenciales y la prueba se detiene si detecta proveedores de IA externos conectados. Los perfiles desactivan la rotación para mantener estable la captura y desactivan las valoraciones en línea para aislar el cambio de gustos.

Se comparan preferencias explícitas, intereses inferidos de favoritos y progreso, aprendizaje en pausa, asistencia local desactivada y un perfil vacío. Se guardan las dimensiones, las primeras tarjetas montadas de cada fila, el nombre del motor declarado por la vista y las capturas a 1280 × 805 y 860 × 550. En tres perfiles también se ejercitan el cambio de género, la restauración de la selección, la valoración de la portada y su reversión en Mis gustos, los botones de portada y el acceso a tarjetas mediante teclado. El recorrido comprueba la interfaz sin iniciar la reproducción.

El archivo `report.jsonl` contiene las observaciones y `summary.json` resume los resultados. `first_ms` mide desde la orden de inicio o cambio de perfil hasta detectar el título de portada. `settled_ms` incluye una espera mínima de 650 ms tras la primera vista y, si hay una petición en curso, el tiempo hasta que deja de estar pendiente. Ninguna cifra representa por sí sola la latencia de inferencia. La disponibilidad de Apple Intelligence depende del equipo y sus condiciones de energía. Hay que examinar el campo `engine` para saber qué vistas incorporaron una decisión del modelo.

La prueba distingue el arte central de la franja lateral en blanco y negro. Se comprueba una escena panorámica o una portada vertical íntegra con la clase de reserva y `object-fit: contain`. Se cuenta cada caso en `art` y se marca como error una imagen central ausente o con otra presentación. El recuento describe lo que se mostró al tomar la captura. La recepción de material panorámico puede depender del catálogo y la red.

## Cobertura de los géneros

Para medir la amplitud de cada selección, ejecuta un recorrido adicional. Los primeros tres perfiles abarcan los 14 géneros. El cuarto selecciona ocho de ellos, marca una serie como descartada y evita Terror. El modelo generativo queda desactivado en estos cuatro perfiles para separar el alcance del catálogo de la elección de portada. El recorrido principal comprueba la participación real de Apple Intelligence.

```sh
python3 -B Tests/Home/check.py ../cobertura --runtime ../compilacion-inicio --coverage
python3 -B Tests/Home/check.py ../control --runtime ../compilacion-inicio --coverage --source /ruta/a/8.7 --baseline
```

`coverage.js` observa durante el recorrido la entrada de `NekoHome.prepare` y la salida original de `NekoHome.compose`. La devuelve intacta y restaura el objeto al salir. Contrasta la portada, el orden y el tamaño de cada fila con la vista de WebKit, incluso en las posiciones que todavía no tienen tarjeta montada. Así no necesita descargar todas las imágenes. El total cuenta la portada rotativa, las tres fichas de la colección cuando exista y las filas personalizadas. Se excluyen las secciones generales, el progreso y las promociones regionales. Cada obra se cuenta una vez por vista, aunque pueda pertenecer a más de un género. La cifra de series incluye ONA según la clasificación de la app.

La prueba exige que los géneros elegidos aparezcan, que cada selección temática respete su etiqueta, que las exclusiones sigan activas y que las obras no se repitan. Como alerta de regresión para estos perfiles con suficiente catálogo, se comprueban al menos dos filas, 20 títulos y 10 series por vista. Esos valores solo rigen en la prueba. La opción `--baseline` mide una versión anterior sin exigir las novedades de 8.8.

En cada perfil se recorre una fila con las teclas Fin e Inicio, se abre la lista del género en Explorar y se vuelve a comprobar la selección y la posición vertical en ambos anchos. A 860 píxeles se solicita otra selección para confirmar que llegan títulos distintos y que se conserva el género. `drawMs` incluye el trabajo síncrono al pulsar una pestaña. `settleMs` añade la espera de observación y no mide el tiempo de carga de todas las portadas. Los catálogos en vivo pueden variar entre ejecuciones.

Para comprobar el modelo por separado se puede ejecutar `Tests/HomeModel.command`. Con `Tests/Home/Bridge.command` se comprueba en WebKit el aislamiento de sesión, la cancelación y la prioridad de la reproducción y el chat.

El campo `missingFeeds` enumera las fuentes que fallaron en cada consulta real. El control adicional `noFeeds` calcula por separado un plan con los listados ausentes y la misma selección de perfil. Se usa para verificar que una caída de la portada no vacía la selección local. Este plan de control no se pinta ni se cuenta en los totales de las capturas. No comprueba la descarga de vídeo ni el funcionamiento de la aplicación sin conexión.

## Portada, colección y Novedades

```sh
python3 -B Tests/Home/check.py ../seleccion --runtime ../compilacion-inicio --editorial --require-apple
```

Este recorrido adicional usa los perfiles de fantasía y misterio. El primero tiene la asistencia activada y el segundo la mantiene apagada. Se pueden elegir otros perfiles con preferencias activas con `--profiles`. Sin `--require-apple`, se admite que se componga una colección local si no llega una propuesta válida del modelo. La marca del motor de la colección se verifica por separado de la portada.

En cada ancho se comprueban el avance y retroceso de destacados con el teclado, la pausa cuando hay movimiento, la separación y el acceso al centro de los controles y la apertura de una ficha desde la colección. Se recorre con las flechas una fila para comprobar que la vista rápida sigue al foco y se navega a Novedades. Allí se abre un destacado, se cierra y se prueban las flechas en los selectores que tienen varias opciones. Los resultados incluyen los nombres de las secciones disponibles y distinguen el índice local de los listados en vivo. Las imágenes de cada paso se guardan por separado. No se reproduce vídeo. Se usa el mismo paquete temporal que en la prueba de Inicio.

El recorrido editorial verifica también el Top en Inicio y en Novedades. Mide el desplazamiento vertical de la cuadrícula al cambiar de título. Comprueba que haya un único puesto en la secuencia de tabulación, que las flechas recorran las filas y que un puntero de paso no altere la selección. Los eventos se generan en el entorno de WebKit. La prueba abre y cierra una ficha dos veces, primero de inmediato y después con tiempo para cargar la imagen. Verifica que el foco vuelva al puesto de origen y que el cierre retire las capas de transición.
