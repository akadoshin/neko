# Neko para iPhone · 10.7

El proyecto incluye la app y la extensión **NekoWidget** para iOS 17 o posterior. El mínimo de sistema y la versión de compilación son comunes a ambos destinos. No hace falta una cuenta para iniciar la aplicación.

## Continuar en otro dispositivo

En **Preferencias → General → Cuenta y sincronización**, crea la cuenta en el primer equipo. En **Ver clave privada**, guarda una copia en tu gestor de contraseñas. En el segundo equipo abre el perfil que quieres conectar y selecciona **Ya tengo una clave**. Revisa el aviso antes de combinar las bibliotecas. Una cuenta corresponde a un perfil.

La app conserva la clave en el llavero y cifra tu copia antes de enviarla. Sin la clave ni un equipo vinculado no se puede recuperar. Desconectar mantiene la copia local. Borrar la cuenta elimina la copia activa del servidor y deja las bibliotecas locales. Las búsquedas se comparan en el dispositivo con los datos públicos de Neko. [Cómo funciona el servicio](https://github.com/akadoshin/neko/blob/main/Backend.md).

En **Inicio**, desliza la fila de géneros hacia los lados para ver las demás opciones. La marca de tinta señala la selección. En **Ver juntos**, elige Crear sala o Unirme. Antes de crear una invitación, elige Misma red Wi-Fi o A distancia.

## Compilar e instalar

1. Abre **Neko.xcodeproj** en Xcode. El esquema **Neko** ejecuta la app y copia su extensión. Para probarla en el simulador elige un iPhone y pulsa **⌘R**. El paquete independiente **Neko-Simulador-arm64.zip** se descomprime y se arrastra a Simulator en un Mac con Apple Silicon.
2. Para un iPhone propio, conecta el teléfono al Mac, desbloquéalo y elígelo como destino. Elige tu equipo de firma en **Signing & Capabilities** tanto para **Neko** como para **NekoWidget**. Si Xcode pide otro identificador, cambia el ajuste de proyecto **NEKO_PHONE_ID** en **Build Settings**, por ejemplo a un identificador de tu equipo. La extensión añade automáticamente el sufijo `.widget`.
3. Pulsa **⌘R** y sigue las indicaciones de confianza y modo de desarrollador. El ZIP del simulador no se instala en un teléfono físico. La firma de desarrollo depende de tu cuenta de Apple.
4. Para compilar después de cambiar la estructura de carpetas puedes regenerar el proyecto con **xcodegen generate --spec Phone.yml**. Guarda antes los ajustes locales de firma.

## Recorrer la biblioteca

- En **Inicio**, mantén pulsada una portada para abrir su ficha rápida. Desliza sobre la ficha hacia los lados para seguir en la fila o hacia arriba y abajo para recorrer la página. Toca de nuevo la pestaña activa para volver al principio.
- En **Mi lista → Mi bitácora**, desliza la fila de secciones para llegar a **Mi año** y **Sincronizar**. La fila permanece a la vista mientras recorres el calendario. Desde la ficha de una obra puedes consultar la **Ruta de saga**.
- Dentro de un chat con Mika, si estás leyendo una respuesta anterior, el botón **Ir al final** te lleva a la conversación más reciente.

## Mika desde la primera sesión

Mika funciona desde la primera apertura sin registrarte ni introducir claves de API. El catálogo, los vectores multilingües y el planificador funcionan en el iPhone. Apple Intelligence interpreta las consultas cuando el dispositivo y el idioma son compatibles.

**Análisis en línea** viene activo. Si recuerdas una escena y el teléfono necesita más ayuda, el servidor de Neko puede elegir automáticamente un modelo de OpenAI o Anthropic. La pregunta apta y las fichas públicas necesarias viajan por TLS. El servidor y el proveedor pueden leerlas. La app no adjunta al análisis credenciales, chats previos ni el historial de reproducción. Evita escribir datos personales.

Puedes usar hasta 8 análisis al día por instalación invitada o 40 por cuenta vinculada, compartidos con tus demás equipos. El cupo se renueva a medianoche, hora de Colombia. En **Mi perfil → Mika y mi privacidad** puedes pulsar **Actualizar cupo de Mika** para comprobar el saldo. Para conservar la IA local y desactivar los envíos al modelo remoto, apaga **Análisis en línea** y deja activo **Usar IA en Mika**.

Si aparece **Borrar claves antiguas**, puedes retirar las claves que las versiones anteriores guardaron para ese perfil. [Consulta cómo decide Mika](../Mika.md).

## Widgets y reproducción

- Tras abrir Neko, añade su widget a la pantalla de inicio o de bloqueo. **Continuar** abre tu último episodio o tu lista si aún no hay progreso. El tamaño mediano también lleva a Mika, Explorar y Descargas. Los atajos usan el perfil activo y mantienen la biblioteca dentro de la app.
- Durante la reproducción compatible con duración conocida, Neko muestra una actividad en directo con avance, pausa y reanudación si el sistema lo permite. En iPhone compatibles también aparece en la Dynamic Island. Toca la actividad para volver. El título de un archivo personal se sustituye por **Vídeo privado**.
- En **Reproducción → Temporizador**, programa una pausa en 15, 30, 45 o 60 minutos. Si prefieres terminar el capítulo actual, elige **Al terminar** para evitar que empiece el siguiente. La hora programada se conserva al pasar de episodio y el temporizador se cancela al cerrar el reproductor. En los canales integrados, utiliza la luna junto a AirPlay. Las listas de reproducción de esos canales solo admiten la pausa por tiempo.
- En **Mi lista → Descargas** importa archivos MP4, M4V o MOV. Los proveedores externos pueden limitar la descarga, AirPlay o la imagen dentro de imagen. Para compartir controles y reacciones abre **Ver juntos**. Ambos participantes necesitan su propio acceso al contenido.
- En los ajustes del reproductor, abre **Escenas y subtítulos** para cargar un archivo SRT o WebVTT desde Archivos. Ajusta el desfase en décimas de segundo. Si guardas el progreso de la serie, puedes marcar una escena y fijar el fin de la apertura.
- En **Mi lista → Mi bitácora → Sincronizar** puedes importar un perfil JSON de Neko. Revisa el resumen antes de combinarlo con el perfil activo.
- La sincronización es opcional e independiente por perfil. El contenido de las descargas queda en cada dispositivo. El catálogo incluye fuentes para adultos. Al navegar se consultan servicios externos. El código original se distribuye bajo MIT y los datos conservan sus licencias de origen en **Resources**.

## Pruebas

Con el esquema **Neko** y un simulador de pruebas vacío, pulsa **⌘U**. Las pruebas recorren las pestañas, la búsqueda, Ver juntos, el calendario, las escenas, Descargas, Mika, los enlaces del widget y la rotación. Las pruebas automáticas de navegación no requieren conectar proveedores de pago.


En el repositorio completo, ejecuta `node Tests/Playback/PhoneControls.cjs` con Playwright y WebKit instalados. Las variables `NEKO_PLAYWRIGHT` y `NEKO_WEBKIT` admiten rutas personalizadas. El recorrido usa cinco tamaños de ventana, una pista simulada y mensajes locales para comprobar el temporizador, su continuidad al cambiar de capítulo, los controles de miniatura y el doble toque en pausa. El envío a una TV y la miniatura del sistema requieren comprobación en hardware compatible.
