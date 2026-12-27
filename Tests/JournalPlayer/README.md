# Pruebas de Escenas y subtítulos

Desde la raíz de Neko en macOS con las herramientas de Xcode, Node.js y ffmpeg con libx264, ejecuta los tres recorridos.

```sh
Tests/OfflinePlayback/run.sh
Tests/Playback/run.sh
Tests/OfflineUI/run.sh
```

- **OfflinePlayback** inyecta `Scenes.js` y el código del reproductor y de la bitácora en un WKWebView aislado. Usa un vídeo H.264 generado localmente. Comprueba guardar, abrir y eliminar escenas, registrar el final de apertura, saltar y quitar el salto, cargar ficheros SRT y WebVTT en el selector de archivos, aplicar desfase, rechazar archivos inválidos y mostrar las opciones para vídeos privados. También verifica la posición del cierre y del acceso en Ajustes, los controles según la pista activa, el cambio de foco, los límites del salto y la conservación del archivo válido si falla un reemplazo. Los archivos de subtítulos se crean en memoria. El selector nativo del sistema no se automatiza.
- **Playback** comprueba la transición de guardar al reproducir a solicitud de descarga. Los metadatos y el tiempo del vídeo son controlados. La URL usa un dominio de prueba y no se descarga. Se usan el lector de candidatos, la decisión del reproductor y el puente de la aplicación para probar el umbral, la red restringida, la ausencia de duplicados y la exclusión de fuentes adaptativas o restringidas.
- **OfflineUI** verifica el proceso a partir de la recepción de la solicitud en el navegador. Descarga un archivo generado desde un servidor en el bucle local de la máquina, compara todos sus bytes y verifica el número de peticiones. Este recorrido necesita una conexión del equipo que el sistema considere sin restricciones para que Neko permita la descarga automática.

Los recorridos son independientes. En producción las descargas de archivos directos requieren HTTPS. La excepción para el servidor HTTP de prueba existe solo en una compilación con `CHECKS`.
