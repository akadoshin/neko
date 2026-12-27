# Enlace privado para Neko Dúo

El modo a distancia necesita una dirección `wss://` de confianza. Quien crea la sala configura esa dirección en Neko y comparte la invitación en privado. La otra persona la pega en su app. En una misma red, el modo local funciona sin este servidor.

Cada persona reproduce su propio vídeo. Este proceso reenvía mensajes binarios entre dos instancias de Neko. La app cifra y autentica los mensajes con ChaChaPoly antes de enviarlos. La invitación contiene la clave, es privada y caduca en diez minutos. El identificador de sala viaja por separado en la cabecera `X-Neko-Room` y nunca sirve como prueba de identidad por sí solo.

## Instalación

Se necesita Node.js 22 o superior. Desde este directorio, como usuario sin privilegios, ejecuta

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
PORT=8787 NEKO_PATH=/duo npm start
```

El proceso escucha únicamente en `127.0.0.1`. Sin variables usa el puerto 8787 y la ruta `/`. La ruta debe coincidir exactamente con la del cliente, incluida la barra final si se usa. Ejecuta una sola instancia por dirección para que ambos lleguen a la misma sala en memoria. Reiniciar el proceso cierra todas las salas.

## Acceso a distancia

En el mismo equipo, configura un proxy HTTPS con un dominio propio y un certificado válido. Este ejemplo va dentro del bloque `server` HTTPS existente de Nginx.

```nginx
location = /duo {
    access_log off;
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Neko-Room $http_x_neko_room;
    proxy_read_timeout 75s;
    proxy_send_timeout 75s;
}
```

Usa en Neko una dirección como `wss://pareja.example.org/duo`, con tu dominio real. El proxy debe aceptar WebSocket directamente, conservar la ruta y evitar redirecciones. Las credenciales, parámetros y fragmentos en la dirección se rechazan. Mantén el puerto del proceso fuera de internet.

El servidor imprime el puerto al arrancar. Las salas viven solo en memoria. El operador de la infraestructura puede observar IP, identificador de sala, horarios y tamaños. Revisa los registros del proxy y del proveedor. El servicio admite salas sin cuentas de usuario. Para uso privado, restringe el acceso en el proxy o mediante una VPN y limita las conexiones por IP. Quien conozca el identificador podría ocupar una plaza y provocar el cierre de la sesión.

## Límites y comprobación

- Hasta 64 salas con dos conexiones por sala. Una tercera recibe HTTP 409. Se rechazan conexiones de navegadores con cabecera `Origin`.
- Diez minutos para esperar a la otra persona y hasta ocho horas juntos. El servidor envía un ping cada 25 segundos. La desconexión de uno cierra la sala.
- Mensajes binarios de 1 a 12 288 bytes, sin compresión. Cada cliente dispone de una ráfaga de 48 mensajes y 96 KiB, con recarga de 16 mensajes y 32 KiB por segundo. Los excesos y las colas de salida saturadas cierran la sesión.
- El primer cliente recibe `waiting`. Al entrar el segundo ambos reciben `paired`. La app comprueba después que los dos conocen la clave.

Para probar el circuito completo del transporte en un Mac con las herramientas de Xcode y Node.js, ejecuta `Tests/DuoRelay/run.sh` desde la raíz del proyecto. La prueba instala las dependencias en un directorio temporal y usa un puerto libre de loopback. El transporte `ws://127.0.0.1` queda limitado a compilaciones de pruebas con `CHECKS`.
