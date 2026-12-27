# Neko 10.7

[Web de Neko](https://neko.akadoshingames.co/) · [Descargar](https://github.com/akadoshin/neko/releases/latest) · [Informar de un problema](https://github.com/akadoshin/neko/issues/new/choose)

[Guía de novedades](Novedades.md) · [iPhone, widgets y actividad en vivo](iPhone/README.md) · [Mika](Mika.md) · [Web y aportes](Web-guide.md)

Neko reúne búsqueda, fichas de series y películas, reproducción, perfiles y recomendaciones en una app para Mac y iPhone. Mika puede identificar obras a partir de pistas y consultar el índice local. Ver juntos permite compartir controles, mensajes y reacciones. Cada persona necesita su propio acceso al vídeo.

## Ejecutar desde el código

| Plataforma | Requisito | Inicio |
| --- | --- | --- |
| Mac | Apple Silicon, macOS 14 o posterior y herramientas de desarrollo de Apple | Ejecuta `./build.command` desde esta carpeta y abre `dist/Neko.app`. |
| iPhone | iOS 17 o posterior y Xcode con el SDK adecuado | Abre `Neko.xcodeproj`, elige el esquema Neko, selecciona un simulador y pulsa ⌘R. Para un teléfono físico selecciona tu equipo en Signing & Capabilities y configura un identificador disponible. |
| Ver juntos en distintas redes | Node.js 22 o posterior | Sigue la guía del [servidor opcional](Relay/README.md). La conexión entre equipos de una misma red puede funcionar directamente. |

El proyecto de iPhone incluye las fuentes comunes y las adaptaciones táctiles de `iPhone/`. Para regenerarlo se usa `xcodegen generate -s Phone.yml`. La firma local de Mac sirve para desarrollo. La distribución a usuarios finales requiere revisar la firma y la notarización.

## Cuenta y sincronización

En **Preferencias → General → Cuenta y sincronización**, crea una cuenta para el perfil actual. Guarda la clave de recuperación del primer dispositivo y vincula el segundo con ella. La copia se cifra antes de salir del equipo. Consulta la [guía de la API y de la caché compartida](Backend.md) para ver los límites, el modelo de privacidad y la instalación propia.

## Mika desde la primera sesión

Puedes pedirle a Mika que identifique un anime por una escena sin crear una cuenta ni configurar claves de API. El análisis en línea está activo por defecto. Para desactivarlo, abre **Mi perfil → Mika y mi privacidad → Análisis en línea**. El catálogo local sigue disponible.

Cuando hace falta ampliar una consulta apta, Neko transmite la pregunta actual y las fichas públicas necesarias por TLS. El servidor puede leer esos datos y elige automáticamente un modelo de OpenAI o Anthropic. La app no adjunta credenciales al modelo, conversaciones anteriores ni el historial de reproducción. Evita incluir datos personales en la pregunta.

Hay hasta **8 análisis diarios por instalación invitada** o **40 por cuenta vinculada** entre todos sus dispositivos. El cupo se renueva a medianoche, hora de Colombia. Consulta [cómo decide Mika](Mika.md) y la [guía para administrar el servicio](Deploy/Mika.md).

## Datos y preferencias

- Neko consulta servicios externos para actualizar el catálogo, consultar fichas y reproducir vídeos. El catálogo incluye fuentes de contenido para adultos. Algunos títulos, búsquedas y solicitudes de imágenes se comunican a sus respectivos servicios.
- Puedes [sincronizar cada perfil](Backend.md) entre el Mac y el iPhone con una clave privada. La función es opcional. Las descargas permanecen en el equipo. Las funciones basadas en Apple Intelligence dependen de la versión del sistema y de los modelos disponibles.
- La credencial de TMDB sigue siendo opcional e independiente de Mika. Guárdala fuera del repositorio.
- Algunas fuentes imponen restricciones de acceso, disponibilidad regional o suscripción. Usa solo recursos que estés autorizado a consultar o guardar. El código abierto de la aplicación no otorga derechos sobre los vídeos o las marcas de terceros.

## Documentación

- [Manual de Mac](MAC.md) y [diseño de la interfaz](Arte.md)
- [Mika](Mika.md), [índice local](Tools/ExploreIndex.md) y [modelos multilingües](Tools/Multilingual.md)
- [Rendimiento](Rendimiento.md) y [catálogo regional](Colombia.md)
- [Atribuciones, licencias de los datos y recursos externos](THIRD_PARTY.md)

## Comprobar una contribución

Con Node.js 22 o posterior, desde la raíz, ejecuta `node --test Tests/*.test.cjs Tools/editorial.test.mjs`. Las pruebas adicionales de macOS están en `Tests/`. Para iPhone, usa ⌘U en un simulador de prueba. Revisa las instrucciones de cada prueba antes de iniciar las que consultan servicios de terceros.

Describe qué cambió, cómo lo probaste y cuál es la procedencia de cualquier recurso nuevo. Elimina credenciales, datos de perfiles, material privado y enlaces temporales de los informes y capturas que compartas.

## Sitio web

Consulta la [guía de la landing y los aportes](Web-guide.md) para preparar las descargas, configurar tu página de apoyo y montar el sitio.

## Licencia

El código propio de Neko se distribuye bajo la [licencia MIT](LICENSE). Los datos, marcas, tipografías, modelos y recursos de terceros conservan sus condiciones y atribuciones indicadas en [THIRD_PARTY.md](THIRD_PARTY.md). Consulta también la [guía de contribuciones](CONTRIBUTING.md).
