# Pruebas de presentación de Mika

En macOS con las herramientas de Xcode, ejecuta desde la raíz de Neko

```sh
python3 -B Tests/Scenes/matrix.py
```

El script reúne los estilos, el renderizador y los controles de la aplicación en un HTML temporal. Compila `Matrix.swift` y monta ese HTML en una ventana de WebKit fuera de pantalla. La página usa títulos del catálogo local, cifras de prueba y una política de contenido sin acceso a la red. Desactiva las animaciones para medir la composición final.

En cada uno de los 12 anchos de panel, de 270 a 685 px, se verifican 26 tipos de vista con 244 respuestas, 586 tarjetas y 2.506 comprobaciones de botones, incluidas las acciones al alternar entre lista y portadas.

| Grupo | Respuestas por ancho | Qué comprueba |
| --- | ---: | --- |
| Guía de Neko | 6 | Pasos visibles y destino de la acción de apertura, sin modificar ajustes. |
| Tramas | 8 | Una o dos ediciones con título corto o largo, acciones del catálogo o búsqueda de la referencia del índice, año y portada. |
| Calificaciones | 52 | Siete intenciones con el desglose de fuentes abierto y cerrado, cifras, votos, atribución y muestra de reseñas. |
| Datos de catálogo | 106 | Clasificación, duelo, comparación de tres y cuatro títulos, ritmo diario, duración total, fecha y ficha. Incluye películas, emisiones con segmentos y títulos sin espacios. |
| Descubrimiento | 32 | Búsqueda, lista, tendencias y recomendaciones similares con uno a cuatro títulos. Verifica el orden de búsqueda y las posiciones de tendencias, incluso sin puesto conocido. |
| Otras respuestas | 40 | Reanudar, tiempo disponible, gustos, recomendaciones, detalle y comparación de atributos. |

Cada línea del informe contiene el ancho del panel y un objeto JSON. `count` indica el número de fallos y `failures` incluye los ocho primeros casos. El proceso termina con error si alguna medida, control, vista o recuento cambia. Las coordenadas toleran hasta 1 px de redondeo. Los controles deben tener etiqueta accesible y medir al menos 24 × 24 px.

Las fichas del índice deben buscar la edición correcta y conservar un sustituto visible al fallar la portada. La matriz comprueba la geometría de los controles de biblioteca. No modifica un perfil, consulta modelos ni verifica reproducción o descargas de imágenes.
