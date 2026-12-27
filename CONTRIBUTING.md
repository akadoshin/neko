# Participar en Neko

Puedes mejorar la navegación con teclado, las etiquetas de VoiceOver, la portada, los filtros o las respuestas de Mika. Para empezar, descarga las fuentes o clona el repositorio y crea una rama para tu cambio.

## Antes de enviar una aportación

- Documenta el comportamiento esperado, qué ocurrió y cómo reproducirlo. Incluye plataforma, versión del sistema y de Neko.
- Usa perfiles de prueba. Borra nombres reales, historial, códigos de invitación, direcciones de red, cookies, claves y enlaces personales de tus capturas y registros.
- Conserva los avisos de atribución de datos y modelos. Documenta el origen y la licencia de cualquier recurso que incorpores.
- Evita introducir archivos de episodios o datos protegidos en el repositorio. Una corrección de reproducción se puede probar con un clip local propio.

## Pruebas

Ejecuta `node --test Tests/*.test.cjs Tools/editorial.test.mjs` con Node 22 o posterior. Para la recuperación local de historias usa `Tests/StoryRecovery.command`. Los scripts `Tests/DuoLocal/run.sh`, `Tests/DuoLink/run.sh` y `Tests/DuoRoom/run.sh` cubren las salas en un entorno de prueba.

En Mac, ejecuta `./build.command`. Para iPhone abre `Neko.xcodeproj`, selecciona un simulador de prueba y ejecuta ⌘U. Para cambios en la web revisa el menú, las descargas, el recorrido con teclado y la preferencia de movimiento reducido en pantalla ancha y estrecha.

Si el repositorio remoto está disponible, envía una solicitud de cambios con los resultados. También puedes generar un parche con `git format-patch -1`. Una posible vulnerabilidad debe comunicarse en privado al responsable del proyecto.
