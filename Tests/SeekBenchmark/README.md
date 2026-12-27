# Saltos y continuidad en WebKit

Requiere Bash, Node.js 20 o posterior, FFmpeg con libx264 y Playwright con WebKit capaz de reproducir H.264 y de ejecutar `requestVideoFrameCallback`. El banco no instala paquetes. Admite las rutas absolutas `NEKO_PLAYWRIGHT` al módulo local de Playwright o playwright-core y `NEKO_WEBKIT` al ejecutable si están fuera de la instalación predeterminada.

Desde la raíz del proyecto, ejecuta una de estas pruebas.

```sh
bash Tests/SeekBenchmark/run.sh
bash Tests/SeekBenchmark/run.sh 007eecb
LAPS=5 DELAY=140 SPEED=300000 bash Tests/SeekBenchmark/run.sh 007eecb
```

La primera prueba lee los archivos actuales sin Git. Las otras también leen Neko 10.3 del historial local mediante `git show`, sin cambiar el árbol de trabajo. Se usan tres repeticiones por versión, 115 ms de latencia por petición y 360 000 bytes/s compartidos por todas las respuestas de vídeo. La primera línea indica el directorio temporal con los MP4 sintéticos, los registros por prueba y `results.json` con muestras y medianas.

El banco ejecuta `mountPlayer` con un iframe local y un servidor HTTP con rangos en `127.0.0.1`. FFmpeg genera un H.264 de 150 s a 24 fps con semilla 104. Sin duración de catálogo y a partir de 2,25 s para evitar el límite entre fotogramas clave, se prueban seis avances de 10 s separados por 35 ms, un salto al segundo 116 y un retroceso breve. La prueba exige alcanzar el destino, seguir presentando fotogramas y agrupar los seis avances en una sola escritura en la versión actual. En una comprobación adicional con duración de catálogo de 24 min, una fuente de 4 min debe descartarse antes de reproducirse o guardar progreso.

- `msFirstForwardFrame` mide desde la última orden hasta el primer fotograma presentado más de 50 ms después del destino en la línea temporal del vídeo.
- `msFirstProgress` exige además avance superior a 100 ms y datos para seguir reproduciendo. Los bytes y las peticiones nuevas se cuentan desde la primera orden de cada gesto hasta confirmar ese avance.
- `cachedAtStart` registra si WebKit ya tenía el destino en algún tramo de `buffered`. Los eventos `waiting` incluyen los provocados por el propio salto. `msWaitingAfterProgress` solo suma esperas iniciadas después de confirmar el avance durante los siguientes 1,8 segundos.

El tiempo varía con el equipo, la versión de WebKit y la carga del sistema. Este banco mide el comportamiento local del reproductor. No comprueba la velocidad ni el contenido de un proveedor externo.
