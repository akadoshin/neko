# Operar Mika en Neko

La app oficial usa el servicio compartido desde el primer inicio. Quien instala Neko no necesita una cuenta de OpenAI o Anthropic. [La guía de Mika](../Mika.md) explica los permisos y dónde se ve el saldo. Los pasos de despliegue de esta página son para quien **administra otra instalación del backend**.

## Cuánto se puede gastar

El [presupuesto de producción](api.jsonc) cubre las llamadas de todos los clientes, incluidos los invitados y las pruebas contra producción. El día y el mes naturales empiezan a medianoche en Bogotá (UTC−5).

| Control | Valor de producción |
| --- | --- |
| Presupuesto de modelos por mes | US$30,00 en total |
| Presupuesto de modelos por día | US$1,25, sujeto al saldo del mes |
| Reserva de seguridad | 15 % sobre la tarifa de entrada y salida, con redondeo hacia arriba |
| Cuenta vinculada | 40 análisis diarios en todos sus equipos, hasta 8 con el modelo de comparación |
| Invitado | 8 diarios por instalación, hasta 2 con el modelo de comparación |
| Red de origen | 40 análisis de invitados y 200 totales por día, agrupados por IPv4 o prefijo IPv6 /64 |
| Picos | 6 envíos por identidad y 30 solicitudes por red cada minuto y ubicación del servicio perimetral |
| Concurrencia | Hasta 12 reservas simultáneas en el servicio y una por identidad |

Los límites se combinan. El saldo personal indica cuántos análisis le quedan a esa identidad. Una solicitud grande puede no caber en el saldo global aunque queden consultas personales. Un invitado tiene una identidad aleatoria que se puede reemplazar al reinstalar. También es posible crear varias cuentas. Por eso hay límites de red y un presupuesto común que se comprueba en cada reserva. Varias personas detrás del mismo router comparten el límite de red.

En [el contador](ledger.mjs), una transacción de SQLite aparta el coste de cada intento **antes** de llamar al proveedor. Se estiman los tokens de entrada con el tamaño en bytes de instrucciones, datos y esquema más una reserva de protocolo. Se suma la salida máxima de la tarea. Si no cabe, se prueba una ruta más barata o se rechaza. Una vez recibida la medición se sustituye la reserva por el coste de los tokens declarados, con margen y sin descontar promociones. Si la respuesta no permite medir el uso, se conserva la reserva máxima incluso al caducar el turno. La caducidad a los 90 segundos libera capacidad de ejecución.

Un error transitorio de acceso o de disponibilidad puede dar lugar a **un** segundo intento con el otro proveedor. Si ocurre, hay dos reservas financieras y un solo análisis personal. Los fallos después de reservar también cuentan para el cupo. Los periodos de espera del proveedor son de un minuto o diez minutos si deniega el acceso. Una entrada rechazada antes de reservar o una respuesta desde memoria no descuenta análisis. Los límites por minuto siguen protegiendo el acceso.

El presupuesto no es un límite contractual de facturación. Cubre las llamadas que pasan por este servicio con las tarifas configuradas. Los impuestos, el alojamiento, las llamadas directas de otras herramientas y otros proyectos que usen las mismas cuentas quedan fuera. Usa proyectos y claves exclusivos para esta instalación cuando sea posible. Revisa tarifas y facturas ante cambios de modelo. En el mes de lanzamiento se apartaron además US$0,25 para las pruebas aisladas del 27 de diciembre de 2026. Es una reserva única, no una medición de su coste.

## Selección de modelos

El servidor controla el destino, los modelos, las instrucciones, la longitud y el esquema. El campo de compatibilidad de proveedor del cliente no determina el enrutamiento. No se aceptan URLs, claves, herramientas, instrucciones del sistema ni modelos elegidos por el cliente. La respuesta pasa controles de estructura y contenido antes de guardarse en memoria.

| Tarea | Primera opción | Entrada y salida en USD por millón de tokens |
| --- | --- | --- |
| Identificar por pistas y explicar conceptos | Claude Haiku 5.5 | 0,10 y 0,50 |
| Analizar una ficha o resumir un episodio | GPT‑6 Luna | 0,10 y 0,50 |
| Contrastar varias fichas o interpretar una pregunta compleja | GPT‑5.4 mini | 0,75 y 4,50 |

Al llegar al 80 % del día, al 85 % del mes o al límite individual de análisis complejos, el servicio deja de seleccionar mini. Haiku y Luna pueden sustituirse si el otro proveedor está indisponible. La salida queda acotada entre 160 y 480 tokens según la tarea. Revisa [los precios configurados](costs.mjs), [OpenAI](https://developers.openai.com/api/docs/pricing), [GPT‑5.4 mini](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/) y [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing). Antes de cambiar de modelo actualiza también el contrato de respuestas en el cliente y prueba ambas plataformas.

## Datos y aislamiento

- La API solo expone `GET /v1/mika/usage` y `POST /v1/mika` para Mika. Exige identidad y rechaza cookies, orígenes de navegador y parámetros de consulta. Las cuentas usan su autorización de sincronización y el servidor comprueba que sigan activas. Los invitados tienen identificador de instalación y un ámbito por perfil. El proveedor no recibe estos identificadores.
- La app comprueba los permisos y procesa en el equipo los gustos y el historial. El Worker y el proveedor pueden leer la pregunta apta y las fichas públicas necesarias para esa tarea. Los filtros reducen envíos accidentales de información personal, pero no detectan todos los datos sensibles. La copia cifrada de la biblioteca va por una ruta independiente. OpenAI recibe `store: false`. Consulta la [política de datos de OpenAI](https://developers.openai.com/api/docs/guides/your-data/) y la [conservación en Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data).
- El catálogo público se comparte. [Las respuestas de Mika](mika.mjs) se aíslan por cuenta o perfil invitado. La caché HTTP se desactiva. El servidor agrupa consultas idénticas en curso y mantiene hasta 24 resultados por ámbito en memoria. Reutiliza preguntas e identificaciones durante cinco minutos y fichas y episodios durante treinta. Al vencer dejan de servirse y se eliminan al consultar de nuevo o al liberar la instancia. Un reinicio puede vaciar la caché antes.
- La base de consumo guarda contadores, no textos de preguntas ni respuestas. Las referencias a identidad y red se calculan con HMAC y cambian cada día. Caducan al día siguiente. Las estadísticas globales diarias y mensuales caducan a los 32 y 92 días de cerrar cada periodo. La limpieza de registros caducados se ejecuta por lotes al reservar. Las trazas y los registros de invocación están desactivados.

## Despliegue propio y verificación

1. Configura tu dominio con la [guía de despliegue](../Backend.md). Conserva las migraciones existentes. Para una instancia nueva elimina `MIKA_TEST_DAY` y elige presupuestos en centavos. Los ajustes inválidos de gasto cierran el acceso de pago. El código limita el mes a 3000 centavos y el día a 150 incluso si la configuración pide más.
2. Guarda los [secretos de Workers](https://developers.cloudflare.com/workers/configuration/secrets/) desde el panel de Cloudflare o por entrada interactiva. Usa una cadena aleatoria privada de al menos 32 bytes para `MIKA_PEPPER`, independiente de las claves de proveedores. Instala al menos un proveedor. Nunca distribuyas estos valores en las apps, en Git ni en archivos de la web.
3. Desde `Deploy` puedes configurar cada secreto por separado.

```sh
npx wrangler secret put MIKA_PEPPER -c api.jsonc
npx wrangler secret put MIKA_OPENAI -c api.jsonc
npx wrangler secret put MIKA_ANTHROPIC -c api.jsonc
```

4. Con el servidor local activo en el puerto 8753, ejecuta `npm run api:test`. Las pruebas ejercitan el contador SQLite, la validación y las rutas HTTP sin enviar consultas de pago. `npm run api:live` solo verifica el saldo. La opción explícita `npm run api:live -- --live` hace cinco análisis reales con una identidad invitada temporal. Comprueba dos perfiles, una solicitud concurrente duplicada, la identificación de un título, una ficha, una comparación y un episodio. Para verificar la instalación oficial se admite `NEKO_TEST_API=https://neko-api.akadoshingames.co`. El script únicamente acepta ese host o el servidor de desarrollo.
5. Para suspender el gasto, publica `MIKA_ENABLED` en `0` en la configuración del Worker. Esto impide nuevos análisis en línea y mantiene cuentas y catálogo. Sustituye secretos comprometidos y revócalos en el proveedor. Cambiar el secreto de identificación renueva los identificadores de los límites diarios y la caché, manteniendo los contadores financieros globales.

## Revisar el consumo

Abre [Data Studio de Cloudflare](https://developers.cloudflare.com/durable-objects/observability/data-studio/) en el objeto `MikaBudget` de nombre `neko-global`. Esta consulta muestra los importes conservadores del servicio. Las vistas por modelo, día y mes se superponen. No sumes las tres.

```sql
SELECT bucket, requests, failures, input, output,
       micros / 1000000.0 AS usd_con_margen
FROM usage
WHERE bucket LIKE 'month:%' OR bucket LIKE 'day:%' OR bucket LIKE 'model:%'
ORDER BY bucket DESC
```

El control global usa [transacciones síncronas de SQLite](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Los [límites de frecuencia del perímetro](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) son aproximados y locales a cada ubicación. La comprobación financiera se mantiene en un único contador transaccional.
