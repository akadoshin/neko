# Identidad visual de Neko 6.6

## Cine

Las películas tienen una ficha de dos columnas. El póster original se muestra junto a una línea de perforaciones y aporta el color al fondo desenfocado. El título en Georgia y el icono de entrada con el destello de Neko distinguen la ficha de cine. El naranja, la trama, los controles y el foco siguen la identidad del resto de Neko. En una obra individual, la fila de recomendaciones ocupa el espacio de los capítulos.

El tiempo de animación de la entrada del póster es de 560 ms. La opción de reducir movimiento de la app o del sistema elimina el efecto. El póster principal se solicita con prioridad alta. Las recomendaciones usan la cuadrícula de carga progresiva.

## Criterios para las próximas versiones

- La serie ocupa el primer plano. Una diagonal, el tramado y un acento naranja bastan para sugerir el manga. Deja espacio limpio alrededor de títulos, subtítulos y controles.
- Usa imágenes reales del catálogo. Cuando falte una ilustración, recurre al nombre de la serie y al gato de Neko. Evita las portadas generadas por IA.
- Mantén los iconos dibujados para Neko, el lenguaje de los botones y el mismo orden de acciones en ambas fuentes. Las etiquetas deben poder leerse con VoiceOver.
- Reserva las transiciones más expresivas para descubrir una serie, empezar a verla o terminar un episodio. El resto de los gestos da una respuesta breve y permite seguir navegando de inmediato. Respeta **Reducir movimiento**.
- Al volver, conserva la fila, el capítulo y el foco. Comprueba esos recorridos con teclado y trackpad en una ventana pequeña y a pantalla completa. Prueba títulos largos, una conexión lenta y la cancelación de acciones.

## Fotogramas y movimiento

Las portadas y los fotogramas provienen de los catálogos. La aplicación busca dos imágenes de la misma serie para cada destacado. Una muestra la escena en color y la otra ocupa una franja diagonal con semitono y escala de grises. Si falta una segunda toma, utiliza el póster disponible. Las imágenes se solicitan al navegar y no se distribuyen dentro del ejecutable.

En el modo de imágenes privadas, las tarjetas +18 muestran su título y el símbolo de Neko sobre un fondo tipográfico. El botón del ojo en **Preferencias** alterna las imágenes durante la sesión.

**Sorpréndeme** monta hasta tres fotogramas de la serie elegida. Los paneles entran en secuencia y dejan los controles disponibles mientras aparecen las imágenes. El gato y su destello acompañan la carga del episodio. Al terminar, la numeración y los seis segmentos de la cuenta atrás indican qué va a empezar y cuándo.

## Recursos editables

- `Resources/lockup.svg` y `Resources/mark.svg` contienen el logotipo y el símbolo del gato.
- `Resources/icons.js` dibuja los controles en una cuadrícula de 24 unidades. Los trazos admiten el color y las transiciones de cada vista.
- `Resources/ink.css` define las diagonales, la trama, la tipografía y los movimientos. `Resources/source.css` contiene los estilos de las tarjetas privadas y el filtro de fuentes.
- `Resources/player.css` y `Resources/player.js` definen la entrada al vídeo y la pantalla final.
- `Resources/stream.css` contiene el indicador de resolución, los cuatro medidores, los controles de prioridad y la lista de plataformas. La página de cada servicio conserva su identidad. La barra superior de `Sources/ProviderView.swift` muestra el dominio y el camino de vuelta a Neko.
- La propuesta A, Guiño, está en `Icon/`. Para regenerar el icono de macOS y el de iPhone, entra en esa carpeta y ejecuta `npm install --no-save @resvg/resvg-js@2.6.2` y `node generate.cjs`.

Los botones conservan etiquetas accesibles. Los cambios de destacado se pueden pausar y la aplicación respeta la opción **Reducir movimiento** de macOS.
