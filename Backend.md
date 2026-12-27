# Neko · Cuenta y servicio compartido

## Ver en el iPhone lo que empezaste en el Mac

1. Abre **Preferencias → General → Cuenta y sincronización** o **Mi bitácora → Sincronizar** en el dispositivo que ya tiene tu biblioteca.
2. Crea una cuenta para el perfil activo. Cuando termine, abre **Ver clave privada** y guarda la clave en un gestor de contraseñas. Quien tenga la clave puede acceder a la cuenta, modificarla o borrarla.
3. En el otro dispositivo, selecciona el perfil de destino. Usa un perfil nuevo si quieres mantener separadas dos bibliotecas. Elige **Ya tengo una clave**, introduce la clave y pulsa **Vincular y combinar**. Para un perfil distinto, usa otra cuenta.
4. Al terminar un episodio, sal del reproductor. Deja la app en primer plano hasta que termine la sincronización. Puedes usar **Sincronizar ahora** en ambos equipos para verificar la hora del último cambio antes de cambiar de pantalla.

Cada perfil tiene una cuenta independiente. La clave no depende del nombre ni de un correo. Si aún tienes un dispositivo vinculado, puedes consultar la clave en él. Si pierdes la clave y todos los dispositivos vinculados, el servicio no puede recuperarla. Conserva una exportación privada adicional antes de reinstalar, cambiar la firma del programa o combinar bibliotecas importantes.

**Desconectar** mantiene los datos locales y retira la vinculación en ese dispositivo. Para **eliminar la cuenta** usa el botón de la sección y confirma. Se borra la copia activa del servidor. Los otros equipos mantienen sus copias locales y detectan la baja al reconectarse. Borrar el perfil en el selector es una acción local. Si pierdes un equipo y quieres revocar su acceso, elimina la cuenta desde un dispositivo de confianza y crea una nueva con otra clave.

### Qué viaja entre equipos

| Dato | Comportamiento |
| --- | --- |
| Lista, favoritos, descartes, géneros y exclusiones | Se combinan. Las bajas posteriores se propagan. |
| Formato, avance de episodio y prioridad de Crunchyroll | Al vincular se adoptan los ajustes de la cuenta. |
| Progreso por episodio, escenas y aperturas | Solo si el historial está habilitado. Prevalece la reproducción con la fecha más reciente, incluso si retrocediste. |
| Aprendizaje a partir de la reproducción | Se respeta la opción local de aprendizaje. Los tiempos vistos y de abandono ayudan a personalizar cuando corresponde. |
| Filtros guardados | Se combinan los filtros estructurados. La búsqueda escrita y los filtros por estudio quedan en el dispositivo. |
| Nombre, avatar, permisos, ajustes propios del equipo, vídeos descargados, chats, credenciales y títulos para adultos | Permanecen fuera de la copia compartida. |

La app sigue funcionando sin cuenta y sin acceso al servicio. Conserva los cambios pendientes en la biblioteca local. No hay garantía de envío si se cierra la app inmediatamente. La copia admite hasta 1.100.000 bytes antes del cifrado. Si se excede un límite se muestra un aviso, sin recortar la biblioteca para forzar la subida.

## Arquitectura

| Parte | Trabajo |
| --- | --- |
| [API](https://neko-api.akadoshingames.co/v1/health) | Worker de Cloudflare independiente de la web. Rutas fijas y límites de frecuencia. |
| Catálogo público | Un mismo índice comprimible para todos. Las cachés de borde guardan los datos por versión. El dispositivo comprueba la huella y revalida por ETag. |
| Tendencias y calendario | GitHub Actions genera dos boletines públicos. Dos objetos independientes conservan la última actualización. La caché de borde se renueva en cinco minutos como máximo. |
| Cuenta privada | Un objeto SQLite de Durable Objects por cuenta. Solo almacena la versión y la última copia cifrada. Las respuestas privadas se marcan para que no se almacenen en la caché HTTP. |
| Mac y iPhone | El llavero protege la clave. La biblioteca, la búsqueda, la personalización y la combinación de cambios se procesan localmente. |
| Mika | [El backend de Mika](Deploy/Mika.md) elige el modelo y administra las claves, el consumo y los límites. Las respuestas se aíslan por cuenta o perfil invitado. El servidor y el modelo pueden leer las consultas en línea, por separado de la copia cifrada de sincronización. |

### Recomendación y búsqueda

La preparación del catálogo enlaza cada edición con alias y vecinos. Usa los vectores multilingües de Model2Vec disponibles en el proyecto y combina similitud, etiquetas, datos de edición y calidad. Cuando faltan vectores usa señales del catálogo. Deduplica familias y limita las alternativas a ocho por edición. La [ficha de la versión activa](https://neko-api.akadoshingames.co/v1/catalog) incluye cobertura, fecha, tamaño y SHA-256. El campo de relaciones indica enlaces dirigidos, no títulos únicos. Consulta las [atribuciones y licencias](https://neko-api.akadoshingames.co/v1/catalog/licenses).

Al activar IA y datos en línea el dispositivo puede descargar el grafo completo. El autocompletado consulta nombres alternativos y propone obras cercanas. Inicio aplica una bonificación limitada a obras ya elegibles según las preferencias del perfil. Los gustos, descartes e historial conservan sus reglas. No se sube cada pulsación ni se usa el historial privado para entrenar un modelo global. Las búsquedas en proveedores externos y las consultas a IA remota se rigen por sus ajustes particulares.

El índice se reconstruye cuando cambian los recursos de origen y se publica la API. El calendario y las tendencias se actualizan por separado con la tarea [Actualizar calendario y tendencias](https://github.com/akadoshin/neko/actions/workflows/boletines.yml), prevista dos veces por hora. Las ejecuciones pueden retrasarse. Solo se solicitan dos vistas públicas fijas a AniList. La tarea extrae campos acotados y descarta respuestas no almacenables. Tras dos horas sin un boletín válido, el cliente puede consultar la fuente directamente según sus permisos. Esta actualización no reentrena los vectores ni amplía el directorio.

### Sincronización y privacidad

El cliente genera una clave aleatoria de 256 bits con CryptoKit. Deriva un secreto de autenticación y otra clave independiente para AES-GCM mediante HKDF. La revisión forma parte de los datos autenticados. La clave de recuperación no se transmite al servidor. El identificador de almacenamiento deriva de una huella del secreto de autenticación. Los dispositivos vinculados comparten autoridad. La API usa HTTPS y no permite iniciar sesión desde una página web.

El servidor conoce la frecuencia de las solicitudes, la revisión y el tamaño de la copia. El alojamiento procesa la IP de conexión y puede conservar datos técnicos o copias de recuperación según su política. Se han desactivado las trazas y los registros de invocaciones del Worker. El borrado de la copia activa no implica borrar dispositivos de terceros ni una purga instantánea de todas las copias de seguridad del proveedor.

La aplicación compara la última base aceptada, el estado local y el remoto. El servidor comprueba la revisión y guarda los cambios en una sola operación atómica. Ante un conflicto devuelve HTTP 409. El cliente vuelve a leer y combinar, con un máximo de tres intentos por ronda. En caso de red intermitente aumenta el tiempo entre intentos. La app agrupa los cambios cercanos y revisa el estado aproximadamente cada 150 segundos en primer plano. Evita competir con el reproductor o interrumpir una edición. Las fechas de progreso dependen de la hora de cada equipo.

## Reproducir y operar el servicio

Usa Node.js 22, Python 3 con NumPy, y las dependencias del proyecto. Desde la raíz del repositorio, en una primera terminal ejecuta lo siguiente.

```sh
cd Deploy
npm ci
npm run api:build
npm run api:dev
```

En otra terminal, desde la raíz, verifica el servidor de desarrollo en el puerto 8753.

```sh
npm --prefix Deploy run api:test
node --test Tests/*.test.cjs Tools/editorial.test.mjs
bash Tests/Account/run.sh
zsh Tests/Atlas.command
```

La última pareja de pruebas requiere macOS y las herramientas de Xcode. Las pruebas de integración del servidor generan cuentas temporales y las eliminan. Los boletines en desarrollo consultan su fuente pública si no se configura el publicador. Nunca uses una clave de una cuenta real para las pruebas.

### Instalación independiente

- Cambia el dominio, nombre de Worker y espacios de límites en `Deploy/api.jsonc`, así como las rutas de la API en `Sources/Account.swift`, `Sources/Atlas.swift`, `Sources/Editorial.swift`, `Deploy/refresh.mjs` y las pruebas si corresponden. Conserva las migraciones de los objetos cuando actualices un servicio existente.
- Ajusta el repositorio permitido en `.github/workflows/boletines.yml` y habilita Actions. Usa una credencial de publicación aleatoria de 32 bytes en base64url sin relleno. Guárdala como secreto `NEKO_BULLETIN` en el repositorio y en el Worker. Nunca la incluyas en el código, la app, los argumentos de procesos ni los archivos distribuidos.
- En `Deploy`, revisa `npm run api:check` y despliega con `npm run api:deploy` en tu cuenta de Cloudflare. Para configurar el secreto del Worker utiliza la entrada interactiva de `npx wrangler secret put NEKO_BULLETIN -c api.jsonc`. Ejecuta manualmente el flujo de boletines y comprueba ambas vistas. La credencial del publicador solo autoriza los dos boletines.
- Vigila las [cuotas de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), los [límites de Workers](https://developers.cloudflare.com/workers/platform/limits/) y los fallos del flujo programado. Los [límites por ubicación](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) ayudan a limitar picos y no equivalen a una cuota global. No hay una prueba de capacidad masiva ni un compromiso de disponibilidad.

### Referencias de diseño

- [Almacenamiento transaccional de Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Caché de Cloudflare Workers](https://developers.cloudflare.com/workers/runtime-apis/cache/)
- [Apple CryptoKit](https://developer.apple.com/documentation/cryptokit/aes/gcm) y [protección del llavero](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlockedthisdeviceonly)
- [Condiciones de uso de los datos de AniList](https://docs.anilist.co/guide/terms-of-use)
