# Buscador y autocompletado

En un Mac con las herramientas de Xcode, abre la carpeta de Neko y ejecuta el recorrido en una carpeta de resultados nueva.

```sh
python3 -B Tests/Autocomplete/check.py ../prueba-buscador --runtime ../compilacion-buscador
```

La prueba usa el ejecutor `Tests/Explore/Runner.swift` y el compilador de `Tests/Explore/check.py`. Se crea una copia de producción con un punto de entrada de prueba, un identificador de paquete único, una ventana de WebKit fuera de pantalla y perfiles desechables. Los servicios de IA de pago no intervienen. Las consultas al catálogo sí necesitan conexión. Se pueden reutilizar las partes nativas de la compilación cuando las fuentes Swift y las condiciones de compilación coinciden.

La prueba controla los dos campos de búsqueda a 1280 × 805 y 860 × 550. Registra el rol y los estados accesibles, la opción activa, los límites visibles, la consulta y la ruta. También cuenta las llamadas con texto a `Catalog.feed` y `Catalog.list`. Ambos métodos siguen ejecutando las consultas reales y el contador no almacena su contenido. La comprobación de privacidad emplea un dominio de correo reservado y una URL de catálogo.

Además de títulos, alias, temporadas, composición en japonés y transposición de letras, se comprueban consultas por trama. Se contrasta la sugerencia con las señales de los índices semánticos de la aplicación, se repite la búsqueda con otro perfil que tiene desactivada la IA y se comprueba que un cambio rápido de consulta no imponga el resultado anterior.

El informe resumido está en `summary.json`. `report.jsonl` incluye los detalles por paso. Los tiempos incluyen el paso nativo, el intercambio con WebKit y la espera de la condición indicada. Excluyen la espera adicional para tomar la captura. El tiempo de los resultados en línea depende de la red. La versión anterior cambiaba la página al completar una pausa, de modo que el tiempo de las sugerencias locales y el de la antigua página de resultados miden eventos distintos.

Para registrar el control anterior sin autocompletado, añade `--source /ruta/a/Neko-8.6 --baseline`. El control mide la reacción ante el mismo prefijo y comprueba la transición a resultados.
