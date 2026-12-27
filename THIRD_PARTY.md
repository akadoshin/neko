# Datos, modelos y recursos de terceros

La licencia del código original cubre únicamente el código del proyecto sobre el que sus contribuidores puedan otorgar esos permisos. Conserva por separado los avisos y las condiciones de los recursos externos. El nombre y los símbolos de Neko identifican el proyecto. Las marcas de otros servicios pertenecen a sus titulares.

## Índices

- [NekoIndex.LICENSE](Resources/NekoIndex.LICENSE) incluye las atribuciones, la Open Database License 1.0 y la Database Contents License 1.0 para los conjuntos allí descritos. Los datos de anime-offline-database y Anime Dataset 2023 se transformaron en tablas de búsqueda, vocabulario y etiquetas. Los procesos de transformación y sus entradas se describen en Tools.
- [NekoMulti.LICENSE](Resources/NekoMulti.LICENSE) identifica por separado los pesos y el tokenizador reducidos de Model2Vec bajo MIT, la selección de subpalabras del español bajo CC BY-SA 4.0 y los vectores de documentos con las atribuciones ODbL y DbCL. Conserva ambos archivos de licencia al redistribuir los recursos correspondientes.
- La [selección de Explorar](Tools/ExploreIndex.md), las fichas iniciales, los [términos](Tools/plot_words.py) y las [proyecciones en español](Tools/PlotVectors.md) utilizan también datos del directorio de JKAnime. Sus referencias de catálogo y las condiciones de los servicios externos tienen una procedencia separada del código. Para redistribuir u operar una instancia propia, comprueba los derechos sobre cada fuente, sustituye las que lo requieran y conserva sus avisos. Los generadores admiten entradas locales.

## Servicios e identidad visual

- Los nombres de obras, identificadores, enlaces, portadas, imágenes y vídeos de los catálogos corresponden a sus respectivos titulares. Los proveedores de vídeo no respaldan necesariamente este cliente. Los términos y la disponibilidad de cada servicio pueden cambiar.
- La integración opcional con TMDB usa su distintivo de atribución en el recurso de disponibilidad regional. This product uses the TMDB API but is not endorsed or certified by TMDB.
- El servidor opcional de Ver juntos declara la dependencia ws con licencia MIT en [su archivo de bloqueo](Relay/package-lock.json). El código de esa dependencia se obtiene por separado.
- Las aplicaciones usan bibliotecas y herramientas del sistema de Apple. Este árbol de fuentes no incluye sus SDK.

Para conservar las huellas de los índices y los pesos, no normalices los binarios ni los sustituyas por punteros de descarga al empaquetar una versión.

## Sitio promocional

Las fuentes [Lilita One](Web/assets/Lilita-LICENSE.txt), [Barlow Condensed](Web/assets/Barlow-LICENSE.txt) e [Inter](Web/assets/Inter-LICENSE.txt) se distribuyen bajo SIL Open Font License 1.1. Las capturas de Neko muestran títulos, carátulas y fotogramas de sus respectivos titulares. La cabecera es una ilustración original generada para el proyecto. El logo de Neko identifica a la app. Las marcas de Apple y GitHub identifican las plataformas compatibles. La licencia MIT del código no supone una licencia de los catálogos o contenidos de terceros.

## Materiales incluidos en la interfaz

Los archivos `Resources/explore-index.js`, `Resources/data.js`, `Resources/plot-words.js` y `Resources/NekoPlots.bin` usan referencias del directorio de [JKAnime](https://jkanime.net/) además de las entradas descritas en las herramientas. La imagen incorporada en `Resources/roof.css` y las capturas en `Web/assets/` se incluyen como parte de la presentación de la aplicación. Las portadas y los fotogramas que aparecen en ellas pertenecen a sus titulares y quedan fuera de la licencia MIT del código.
