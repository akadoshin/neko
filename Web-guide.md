# Página de Neko

En **Web/** están el HTML, los estilos, el JavaScript y los recursos locales. No hay un gestor de paquetes en producción. El resultado se sirve como sitio estático, incluso en una subcarpeta.

## Cambiar el destino de «Invítame un café»

En **config.js** de la web distribuida, escribe el enlace de tu propia página de apoyo como valor de **coffee**. Por ejemplo, utiliza el enlace público de tu perfil verificado de Ko-fi o Buy Me a Coffee. El botón de la cabecera y el de la sección de apoyo abrirán el mismo sitio externo. Solo se aceptan enlaces HTTPS sin credenciales. No copies claves de API en este archivo.

Si el valor está vacío, la página explica que aún no recibe pagos y muestra formas de contribuir. Para conservar el cambio al generar versiones nuevas, edita **Web/config.js** en el código o define la variable de entorno **NEKO_CAFE**.

## Generar una versión

Para preparar todos los ZIP necesitas Git, Node 22 o posterior y unzip. Si partiste de un archivo de código sin historial, inicializa un repositorio en la carpeta del proyecto, revisa los archivos y registra los cambios antes de generar la web.

Coloca **Neko-10.5-Mac.zip**, **Neko-iPhone.zip** y **Neko-Simulador-arm64.zip** en una carpeta de trabajo `artifacts/`. Ejecuta desde la raíz del repositorio:

```sh
node Tools/site.mjs artifacts dist/web
cd dist/web/descargas
shasum -a 256 -c SHA256SUMS.txt
```

El proceso valida los ZIP, genera un archivo de fuentes desde el último commit de Git, calcula las huellas SHA-256 y escribe la carpeta web. Usa una ruta de salida nueva en cada ejecución. Puedes abrir **index.html** o servir la carpeta generada con `python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/web` desde la raíz.

## Publicar

Antes de difundir una compilación revisa los avisos de [terceros](THIRD_PARTY.md) y los derechos de distribución de los recursos. El repositorio contiene código, datos, herramientas y la web. Los ZIP de la app se gestionan como archivos de versión.

En un alojamiento estático que acepte el tamaño de los ZIP, basta con desplegar la carpeta web, incluida **descargas/**. Si utilizas GitHub Pages, una alternativa consiste en subir los cuatro ZIP y SHA256SUMS.txt a una versión de GitHub Releases y configurar **release** con el prefijo público de descarga de esa versión. En este caso puedes publicar la carpeta de la web sin **descargas/**.

| Configuración | Variable al generar | Uso |
| --- | --- | --- |
| coffee | NEKO_CAFE | Enlace de tu página de aportes |
| repository | NEKO_REPO | URL del repositorio público |
| website | NEKO_SITE | Dirección canónica que se ofrece al compartir |
| release | NEKO_RELEASE | URL base de la versión para los archivos de descarga |

El script genera archivos locales. No modifica cuentas, no activa GitHub Pages y no inicia cobros.

## Publicar en el dominio de Neko

El sitio público usa Workers Static Assets para la web y GitHub Releases para los ZIP. El directorio de despliegue contiene solamente la web, las licencias y la configuración pública. La aplicación se compila y se prueba por separado.

En la raíz del repositorio, con los tres ZIP de la versión en `artifacts/` y una carpeta `dist/web` que aún no exista, prepara los archivos.

```sh
NEKO_REPO=https://github.com/akadoshin/neko \
NEKO_SITE=https://neko.akadoshingames.co/ \
NEKO_RELEASE=https://github.com/akadoshin/neko/releases/download/v10.5 \
node Tools/site.mjs artifacts dist/web
node Deploy/prepare.mjs dist/web
npm ci --prefix Deploy
npm run check --prefix Deploy
npm run dev --prefix Deploy
```

Comprueba el sitio en `http://127.0.0.1:8741`. Sube los archivos de `dist/web/descargas` a la versión correspondiente de GitHub y verifica las huellas de los ZIP. El propietario del dominio puede ejecutar `npm run deploy --prefix Deploy` tras comprobar la cuenta y la ruta en `Deploy/wrangler.jsonc`. En un fork, sustituye primero dominio, repositorio, creador y archivo de financiación por los propios.

En la web oficial, si `NEKO_CAFE` está vacío, el Worker consulta la página pública de GitHub Sponsors del creador configurado. Una redirección al perfil o un error mantiene la opción de contribuir en GitHub. La respuesta se guarda en caché durante diez minutos. Los pagos se realizan en la plataforma externa. La cuenta de cobro debe activarla su titular.
